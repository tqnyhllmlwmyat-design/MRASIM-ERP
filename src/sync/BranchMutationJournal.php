<?php
declare(strict_types=1);
require_once __DIR__.'/BranchBatchOutbox.php';

/** Internal transaction journal. The caller supplies only a trusted replica
 * codec dispatcher; no request-supplied callback or body is executable.
 * Local auth/session/audit/notification delivery records are not copied as
 * business changes. Unsupported branch data mutations abort the transaction. */
final class BranchMutationJournal
{
    private array $changes=[];
    private readonly Closure $encode;
    private bool $flushed=false;
    public function __construct(private readonly BranchBatchOutbox $outbox,callable $encode){$this->encode=Closure::fromCallable($encode);}
    public function checkpoint():int{return count($this->changes);}
    public function rollbackTo(int $checkpoint):void{
        if($checkpoint<0||$checkpoint>count($this->changes))throw new LogicException('Invalid branch journal checkpoint');
        $this->changes=array_slice($this->changes,0,$checkpoint);
        $this->flushed=false;
    }
    public function capture(string $table,?array $old,?array $new):void{
        // Authentication secrets/sessions, audit and external notification
        // delivery are node-local; they must not be replayed as business writes.
        if(in_array($table,['audit_events','auth_records','notifications','sync_conflicts'],true))return;
        if($this->flushed)throw new LogicException('Mutation attempted after journal flush');
        $change=($this->encode)($table,$old,$new);
        if(!is_array($change)||($change['table']??null)!==$table)throw new Fault(409,'No verified replication codec for this change.');
        $this->changes[]=$change;
        // Fail before committing instead of splitting a financial transaction.
        if(count($this->changes)>256)throw new Fault(409,'Transaction exceeds supported branch batch size.');
    }
    public function flush():void{
        if($this->changes===[])return;
        if($this->flushed)throw new LogicException('Duplicate transaction journal flush');
        $this->outbox->enqueue(hex(newId()),$this->changes);
        $this->flushed=true;
    }
    public function committed():void{$this->changes=[];$this->flushed=false;}
}
