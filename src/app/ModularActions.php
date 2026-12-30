<?php
declare(strict_types=1);

/** Build 47 extensions with typed business commands, not client table writes. */
function modularOwnCommand(string $name): bool
{
    return in_array($name, ['catalog.typeSave','catalog.typeDelete','catalog.categorySave','catalog.categoryDelete',
        'catalog.mediaCover','catalog.mediaArchive','catalog.mediaTheme','booking.createHold','booking.acceptHold',
        'customer.save','complaint.save','sync.ackConflict','settings.runtime','settings.diagnostic','document.createIssue','document.reviseIssue','document.verifyDigest','document.invoiceSources'], true);
}

function modularCatalogTypes(array $org): array
{
    $defaults=[
        ['HALL','قاعة رئيسية','HL','SPACE',['capacity','area_layout','prep_time','location']],
        ['HALL_SECTION','جناح / قسم قاعة','SEC','SUB_SPACE',['capacity','parent_hall','area_layout','prep_time','location']],
        ['EXCLUSIVE_ASSET','مورد حصري','EXA','EXCLUSIVE_RESOURCE',['prep_time','location','stock_qty','compatible_halls']],
        ['SERVICE','خدمة مناسبات','SRV','SERVICE_ADDON',['service_ops','compatible_halls']],
        ['AMENITY','إضافة تكميلية','AMN','SERVICE_ADDON',['amenity_order','compatible_halls']],
    ];
    $types=[];
    foreach($defaults as [$kind,$name,$prefix,$behavior,$fields]) $types[$kind]=['type_id'=>$kind,'name_ar'=>$name,
        'code_prefix'=>$prefix,'base_behavior'=>$behavior,'item_kind'=>$kind,'is_system'=>true,'fields'=>$fields,'prep_labels'=>['تجهيز','تنظيف']];
    $policy=is_array($org['booking_policy']??null)?$org['booking_policy']:unpackJson($org['booking_policy']??null);
    foreach($policy['catalog_types']??[] as $type) if(is_array($type)&&isset($type['type_id'])) $types[$type['type_id']]=$type;
    return array_values($types);
}

function modularCatalogCategories(array $org,array $items): array
{
    $policy=is_array($org['booking_policy']??null)?$org['booking_policy']:unpackJson($org['booking_policy']??null);
    return array_values(array_unique(array_filter([...($policy['catalog_categories']??[]),...array_column($items,'category')], 'is_string')));
}

function modularCatalogAttributes(Context $ctx,array $unit,string $kind,string $offering,array $a,?array $old,array $data): array
{
    $out=[];
    foreach(['min_capacity'=>[1,50000],'area_sqm'=>[1,1000000],'stock_qty'=>[1,500],'min_order_qty'=>[1,10000],
        'max_order_qty'=>[1,10000],'staff_count'=>[0,500],'service_hours'=>[0,48],'min_guests'=>[0,50000]] as $key=>[$min,$max]) {
        if(array_key_exists($key,$a)) $out[$key]=$a[$key]===null?null:boundedInt($a[$key],$min,$max);
    }
    foreach(['seating_style'=>100,'supply_unit'=>60,'savings_note'=>160] as $key=>$len)
        if(isset($a[$key])) $out[$key]=label($a[$key],$len,false);
    foreach(['requires_technician','prep_blocks_calendar'] as $key)
        if(array_key_exists($key,$a)) $out[$key]=(bool)$a[$key];
    if(isset($out['min_order_qty'],$out['max_order_qty'])&&$out['min_order_qty']>$out['max_order_qty'])throw new Fault(422,'الحد الأقصى للطلب أقل من الحد الأدنى.');
    foreach(['compatible_hall_ids','applicable_hall_ids','bundle_item_ids'] as $field) {
        if(!array_key_exists($field,$a))continue;
        if(!is_array($a[$field])||!array_is_list($a[$field])||count($a[$field])>100)throw new Fault(422,'قائمة العناصر غير صالحة.');
        $ids=[];$sum=0.0;
        foreach($a[$field] as $hex) {
            $item=$ctx->record('catalog_items',$hex);
            if($item['unit_id']!==$unit['id']||$item['state']==='ARCHIVED'||($old&&$old['id']===$item['id']))throw new Fault(422,'العنصر غير متاح في الفرع.');
            if($field!=='bundle_item_ids'&&!in_array($item['item_kind'],['HALL','HALL_SECTION'],true))throw new Fault(422,'اختر قاعة أو جناحًا.');
            if($field==='bundle_item_ids'){
                $rules=unpackJson($item['price_rules']);
                if(in_array(($rules['offering']??''),['PACKAGE','OFFER'],true))throw new Fault(422,'لا تدرج باقة داخل باقة.');
                if($item['currency_code']!==($data['currency_code']??$old['currency_code']??$unit['default_currency']??$ctx->org['default_currency']))
                    throw new Fault(422,'يجب أن تكون مكونات الباقة بالعملة نفسها.');
                $sum+=(float)$item['base_price'];
            }
            $ids[]=hex($item['id']);
        }
        if(count($ids)!==count(array_unique($ids)))throw new Fault(422,'لا تكرر العنصر.');
        $out[$field]=$ids;
        if($field==='bundle_item_ids'){
            if(!in_array($offering,['PACKAGE','OFFER'],true)||!$ids)throw new Fault(422,'حدد مكونات الباقة.');
            $base=(float)decimalValue($data['base_price']??$old['base_price']??0);
            $out['bundle_components_sum']=round($sum,4);
            $out['savings_amount']=max(0,round($sum-$base,4));
            $out['savings_percent']=$sum>0?round($out['savings_amount']/$sum*100,2):0;
        }
    }
    if(isset($a['execution_mode'])){
        $out['execution_mode']=choiceValue($a['execution_mode'],['تنفيذ داخلي','داخلي','فريق داخلي','مورد خارجي']);
        if($out['execution_mode']==='مورد خارجي'){
            requireModule($ctx,'suppliers');
            $supplier=$ctx->record('suppliers',$a['supplier_id']??'');
            if($supplier['managing_unit_id']!==$unit['id']||$supplier['state']!=='ACTIVE')throw new Fault(422,'المورد غير متاح لهذا الفرع.');
            $out['supplier_id']=hex($supplier['id']);
        } else $out['supplier_id']=null;
    }
    foreach(['valid_from','valid_to'] as $key)if(isset($a[$key])){
        $v=$a[$key];if($v!==''&&(!is_string($v)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$v)||!checkdate((int)substr($v,5,2),(int)substr($v,8,2),(int)substr($v,0,4))))throw new Fault(422,'تاريخ العرض غير صالح.');
        $out[$key]=$v;
    }
    return $out;
}

function modularCatalogMedia(array $items,array $files,array $org): array
{
    $out=[];
    foreach($items as $item){
        $r=$item['price_rules']??[];
        foreach($r['media_themes']??[] as $theme) if(is_array($theme)){
            $out[]=$theme+['item_id'=>$item['id'],'unit_id'=>$item['unit_id'],'source_type'=>'THEME','state'=>'CLEAN',
                'is_cover'=>($r['cover_media_id']??null)===($theme['id']??null)];
        }
    }
    $byItem=array_column($items,null,'id');
    foreach($files as $a){
        if(($a['file_purpose']??'')!=='HALL_MEDIA'||!isset($byItem[$a['target_item_id']]))continue;
        $i=$byItem[$a['target_item_id']];$r=$i['price_rules']??[];
        $m=$r['media_metadata'][$a['id']]??[];
        $out[]=['id'=>$a['id'],'item_id'=>$i['id'],'unit_id'=>$a['unit_id'],'source_type'=>'UPLOAD',
          'asset_url'=>'./api.php?r=file&id='.$a['id'].'&org='.rawurlencode((string)$org['public_slug']),
          'mime_type'=>$a['verified_mime'],'caption'=>$m['caption']??$a['original_name'],'alt'=>$m['caption']??$a['original_name'],
          'sort_order'=>$m['sort_order']??1,'state'=>$a['state'],'created_at'=>$a['created_at'],'row_version'=>$a['row_version'],
          'is_cover'=>($r['cover_media_id']??null)===$a['id']];
    }
    return $out;
}

function modularBookings(Context $ctx,array $rows): array
{
    foreach($rows as &$b){
        $p=$b['policy_snapshot']??[];
        $b['booking_no']=$b['booking_ref'];$b['item_id']=$b['resource_id'];
        $b['item_name']=$b['hall_name'];$b['customer_id']=$b['customer_user_id'];$b['customer_phone']=$b['phone'];
        $b['event_title']=$p['event_title']??$b['event_type'];$b['total_amount']=$b['invoice_amount'];
        $b['deposit_paid']=$b['paid_amount'];$b['received_amount']=$b['paid_amount']+($b['unapplied_amount']??0);$b['advance_applied_amount']=$b['paid_amount'];$b['advance_unapplied_amount']=$b['unapplied_amount']??0;$b['deposit_required']=$b['deposit_required']??0;
        $b['alt_offer']=null;
        if(isset($b['alternative'])){
            $a=$b['alternative'];$meta=$p['alternative']??[];
            $b['alt_offer']=['item_id'=>$a['resource_id'],'item_name'=>$a['hall_name'],'start_at'=>$a['use_from'],
                'end_at'=>$a['use_to'],'expires_at'=>$a['expires_at'],'status'=>$meta['status']??'PENDING','id'=>$a['id']];
        }
    }
    unset($b);return $rows;
}

function modularCustomers(Context $ctx,array $state):array
{
    if(!$ctx->can('bookings'))return [];
    $bookings=[];
    foreach($state['bookings'] as $b)if(!empty($b['customer_user_id'])&&$ctx->can('bookings',requireId($b['unit_id'])))$bookings[$b['customer_user_id']]=$b;
    // The CRM scope is held in the existing user policy. It is not an auth grant.
    $jsonOrg=$ctx->db->mysql?"JSON_UNQUOTE(JSON_EXTRACT(notification_preferences,'$.crm.org_id'))":"JSON_EXTRACT(notification_preferences,'$.crm.org_id')";
    $allowedUnits=[];foreach($ctx->units as $unit)if($ctx->can('bookings',$unit['id']))$allowedUnits[]=hex($unit['id']);
    $jsonUnit=$ctx->db->mysql?"JSON_UNQUOTE(JSON_EXTRACT(notification_preferences,'$.crm.unit_id'))":"JSON_EXTRACT(notification_preferences,'$.crm.unit_id')";
    $users=$allowedUnits?$ctx->db->all("SELECT * FROM users WHERE $jsonOrg = ? AND $jsonUnit IN (".implode(',',array_fill(0,count($allowedUnits),'?')).")",[hex($ctx->org['id']),...$allowedUnits]):[];
    $byId=[];
    foreach($state['users'] as $u)if(isset($bookings[$u['id']]))$byId[$u['id']]=$u;
    foreach($users as $u){
        $p=unpackJson($u['notification_preferences'])['crm']??[];
        if(($p['org_id']??null)!==hex($ctx->org['id'])||!is_string($p['unit_id']??null)||!refId($p['unit_id'])||!$ctx->can('bookings',requireId($p['unit_id'])))continue;
        $byId[hex($u['id'])]=safeRow('users',$u);
    }
    $out=[];
    foreach($byId as $id=>$u){
        $p=$u['notification_preferences']['crm']??[];$b=$bookings[$id]??null;
        $unit=$p['unit_id']??$b['unit_id']??null;
        if(!$unit||!$ctx->can('bookings',requireId($unit)))continue;
        $u['unit_id']=$unit;$u['name']=$u['display_name'];$u['segment']=$u['customer_type']??'INDIVIDUAL';
        $u['preferred_currency']=$p['preferred_currency']??$ctx->org['default_currency'];$u['national_id_or_cr']=$p['identifier_mask']??'';
        $u['tags']=[$u['segment']];unset($u['notification_preferences']['crm']);
        $out[]=$u;
    }
    return $out;
}

function modularAction(Context $ctx,string $name,?string $id,?int $version,array $data): array
{
    if($name==='document.invoiceSources'){
        require_once __DIR__.'/Booking.php';require_once __DIR__.'/Finance.php';
        $booking=$ctx->record('bookings',$data['booking_id']??'');$ctx->must('documents',$booking['unit_id']);
        $source=bookingDocSource($ctx,$booking,'INVOICE');
        if(!$source)return ['source_id'=>null,'lines'=>[]];
        $prior=bookingDocAlreadyInvoiced($ctx,$booking);$lines=[];
        foreach(bookingDocLines($ctx,$source) as $line){
            $used=$prior[bookingDocSourceKey($ctx,$line)]??['quantity'=>0,'amount'=>0];
            $qty=finQuantity($line['quantity'])-$used['quantity'];$remaining=finMoney($line['net_amount'],true)-$used['amount'];
            if($qty<=0||$remaining<0)continue;
            $lines[]=['id'=>hex($line['id']),'description'=>$line['description_snapshot'],'line_kind'=>$line['line_kind'],'unit_code'=>$line['unit_code'],
                'quantity'=>finFormat($qty,3),'unit_price'=>$line['unit_price'],'net_amount'=>finFormat($remaining)];
        }
        return ['source_id'=>hex($source['id']),'currency_code'=>$source['currency_code'],'lines'=>$lines];
    }
    if(in_array($name,['document.createIssue','document.reviseIssue','document.verifyDigest'],true)){
        require_once __DIR__.'/Booking.php';require_once __DIR__.'/Finance.php';
        if($name==='document.verifyDigest'){
            $d=$ctx->record('documents',$id);$ctx->must('documents',$d['unit_id']);expectVersion($d,$version);
            if(!$d['content_digest']||!$d['issued_at']||!in_array($d['doc_kind'],['QUOTE','CONTRACT','INVOICE','BOOKING_ACK'],true))
                throw new Fault(409,'الوثيقة ليست إصدارًا مثبتًا قابلًا للتحقق.');
            $digest=bookingDocContentDigest($d,bookingDocLines($ctx,$d));
            return ['id'=>$id,'valid'=>hash_equals($d['content_digest'],$digest),'message'=>hash_equals($d['content_digest'],$digest)?'بصمة محتوى الإصدار مطابقة.':'بصمة الإصدار غير مطابقة.'];
        }
        $r=bookingDocAction($ctx,$name==='document.createIssue'?'document.create':'document.revise',$id,$version,$data);
        return bookingDocAction($ctx,'document.issue',$r['id'],(int)$r['row_version'],[]);
    }
    if($name==='booking.createHold'||$name==='booking.acceptHold'){
        require_once __DIR__.'/Booking.php';require_once __DIR__.'/Finance.php';
        if($name==='booking.createHold'){
            $data['draft']=false;
            $r=bookingDraft($ctx,$data);
            $b=$ctx->record('bookings',$r['id']);
        }else{
            $b=$ctx->record('bookings',$id);expectVersion($b,$version);
            $ctx->must('bookings',$b['unit_id']);
            if((bookingMeta($b)['alternative']['status']??null)!=='ACCEPTED'){
                bookingRespond($ctx,$b,['response'=>'ACCEPT'],true);
                $b=$ctx->record('bookings',$id);
            }
        }
        $ctx->must('bookings',$b['unit_id']);
        return bookingHold($ctx,$b);
    }
    if($name==='customer.save'){
        $unit=$ctx->unit(requireId($data['unit_id']??''));$ctx->must('bookings',$unit['id']);
        $old=$id?$ctx->db->get('users',requireId($id)):null;
        if($id&&!$old)throw new Fault(404,'العميل غير متاح.');
        if($old){
            expectVersion($old,$version);
            $visible=array_column(modularCustomers($ctx,stateFor($ctx)),'id');
            if(!in_array($id,$visible,true))throw new Fault(403,'العميل خارج نطاقك.');
            // Do not overwrite credentials or verified identifiers of portal users.
            if($ctx->db->one("SELECT id FROM auth_records WHERE user_id=? AND credential_kind='PASSWORD' AND state='ACTIVE'",[bytes($old['id'])])
               &&($data['phone_e164']??$old['phone_e164'])!==$old['phone_e164'])throw new Fault(409,'يعدّل العميل رقم حسابه من الهوية.');
        }
        $phone=label($data['phone_e164']??$old['phone_e164']??'',16);
        if(!preg_match('/^\+[1-9][0-9]{7,14}$/D',$phone))throw new Fault(422,'رقم الهاتف غير صالح.');
        $prefs=unpackJson($old['notification_preferences']??null);
        $crm=$prefs['crm']??[];
        $crm['org_id']=hex($ctx->org['id']);$crm['unit_id']=hex($unit['id']);
        $crm['preferred_currency']=choiceValue($data['preferred_currency']??$crm['preferred_currency']??$ctx->org['default_currency'],['YER-OLD','YER-NEW','SAR','USD']);
        if(isset($data['national_id_or_cr'])&&$data['national_id_or_cr']!==($crm['identifier_mask']??null)){
            $identifier=label($data['national_id_or_cr'],80,false);
            $crm['identifier_mask']=$identifier===''?'':str_repeat('•',max(0,mb_strlen($identifier)-4)).mb_substr($identifier,-4);
            // Retain identifier encrypted; never return it in the projection.
            $crm['identifier_ciphertext']=$identifier===''?null:base64_encode(encryptLocal($ctx->db->config,$identifier));
        }
        $prefs['crm']=$crm;
        $fields=['display_name'=>label($data['name']??$old['display_name']??'',160),'phone_e164'=>$phone,
            'customer_type'=>label($data['segment']??$old['customer_type']??'INDIVIDUAL',32),
            'company_name'=>label($data['company_name']??$old['company_name']??'',160,false),
            'crm_notes'=>label($data['crm_notes']??$old['crm_notes']??'',2500,false),'notification_preferences'=>$prefs];
        $row=$old?$ctx->db->update('users',$old,$fields,$ctx->actor):$ctx->db->insert('users',$fields+['state'=>'ACTIVE'],$ctx->actor);
        return ['id'=>hex($row['id']),'message'=>'تم حفظ ملف العميل.'];
    }
    if($name==='complaint.save'){
        $old=$id?$ctx->record('complaints',$id):null;
        if($old){
            $ctx->must('bookings',$old['unit_id']);expectVersion($old,$version);
            $state=choiceValue($data['state']??$old['state'],['OPEN','IN_PROGRESS','ESCALATED','RESOLVED','CLOSED']);
            $trans=['OPEN'=>['OPEN','IN_PROGRESS','ESCALATED','RESOLVED'],'IN_PROGRESS'=>['IN_PROGRESS','ESCALATED','RESOLVED'],
                'ESCALATED'=>['IN_PROGRESS','ESCALATED','RESOLVED'],'RESOLVED'=>['RESOLVED','CLOSED','IN_PROGRESS'],'CLOSED'=>['CLOSED']];
            if(!in_array($state,$trans[$old['state']],true))throw new Fault(409,'انتقال حالة الشكوى غير متاح.');
            if(array_key_exists('resolution',$data)){
                if(!is_array($data['resolution']))throw new Fault(422,'بيانات المعالجة غير صالحة.');
                $res=$data['resolution'];$required=in_array($state,['RESOLVED','CLOSED'],true);
                $resolution=packJson(['schema'=>'MRASIM_COMPLAINT_RESOLUTION_V1',
                    'root_cause'=>label($res['root_cause']??'',1000,$required),
                    'summary'=>label($res['summary']??'',2500,$required),
                    'compensation_proposed'=>choiceValue($res['compensation_proposed']??'NONE',['NONE','DISCOUNT','VOUCHER','REFUND'])]);
                if(strlen($resolution)>16000)throw new Fault(422,'بيانات المعالجة طويلة.');
            }else $resolution=label($data['resolution_note']??$old['resolution_note']??'',4000,in_array($state,['RESOLVED','CLOSED'],true));
            $row=$ctx->db->update('complaints',$old,['state'=>$state,'resolution_note'=>$resolution,
                'resolved_at'=>in_array($state,['RESOLVED','CLOSED'],true)?($old['resolved_at']??utc()):null,
                'closed_at'=>$state==='CLOSED'?($old['closed_at']??utc()):null],$ctx->actor);
        }else{
            $booking=!empty($data['booking_id'])?$ctx->record('bookings',$data['booking_id']):null;
            $unit=$booking?$ctx->unit($booking['unit_id']):$ctx->unit(requireId($data['unit_id']??''));
            $ctx->must('bookings',$unit['id']);
            $severity=choiceValue($data['severity']??'MEDIUM',['LOW','MEDIUM','HIGH','CRITICAL']);
            $hours=['LOW'=>72,'MEDIUM'=>24,'HIGH'=>12,'CRITICAL'=>4][$severity];
            // Title and description remain a single durable complaint summary.
            $summary=label($data['summary']??'',2500);
            $row=$ctx->db->insert('complaints',['org_id'=>$ctx->org['id'],'unit_id'=>$unit['id'],
                'booking_id'=>$booking['id']??null,'customer_user_id'=>$booking['customer_user_id']??null,
                'assigned_user_id'=>$ctx->signedIn()['id'],'complaint_no'=>'CMP-'.strtoupper(bin2hex(random_bytes(8))),
                'category'=>label($data['category']??'SERVICE',64),'severity'=>$severity,'state'=>'OPEN',
                'sla_due_at'=>utc(time()+$hours*3600),'summary'=>$summary],$ctx->actor);
        }
        return ['id'=>hex($row['id']),'state'=>$row['state'],'message'=>'تم حفظ الشكوى.'];
    }
    if(str_starts_with($name,'catalog.type')||str_starts_with($name,'catalog.category')){
        $ctx->must('catalog',$ctx->org['id']);expectVersion($ctx->org,$version);
        $policy=unpackJson($ctx->org['booking_policy']);
        if(str_starts_with($name,'catalog.type')){
            $types=array_column(modularCatalogTypes($ctx->org),null,'type_id');
            $key=$data['type_id']??'';
            if($name==='catalog.typeDelete'){
                if(!isset($types[$key])||$types[$key]['is_system'])throw new Fault(422,'النوع الأساسي محمي.');
                unset($types[$key]);
            }else{
                $existing=$types[$key]??null;
                $prefix=resourceCode($data['code_prefix']??'CST','CST');
                if(strlen($prefix)>6)throw new Fault(422,'رمز النوع طويل.');
                $behavior=choiceValue($data['base_behavior']??'SERVICE_ADDON',['SPACE','SUB_SPACE','EXCLUSIVE_RESOURCE','SERVICE_ADDON']);
                $fields=$data['fields']??[];
                if(!is_array($fields)||array_diff($fields,['capacity','area_layout','prep_time','location','parent_hall','stock_qty','compatible_halls','service_ops','amenity_order']))throw new Fault(422,'حقول النوع غير صالحة.');
                $key=$existing?$existing['type_id']:'CUSTOM_'.strtoupper(bin2hex(random_bytes(6)));
                $kind=['SPACE'=>'HALL','SUB_SPACE'=>'HALL_SECTION','EXCLUSIVE_RESOURCE'=>'EXCLUSIVE_ASSET','SERVICE_ADDON'=>'SERVICE'][$behavior];
                $types[$key]=['type_id'=>$key,'name_ar'=>label($data['name_ar']??'',80),'code_prefix'=>($existing['is_system']??false)?$existing['code_prefix']:$prefix,
                    'base_behavior'=>($existing['is_system']??false)?$existing['base_behavior']:$behavior,
                    'item_kind'=>($existing['is_system']??false)?$existing['item_kind']:$kind,'fields'=>array_values(array_unique($fields)),
                    'is_system'=>$existing['is_system']??false,'prep_labels'=>$existing['prep_labels']??['تجهيز','تنظيف']];
            }
            $policy['catalog_types']=array_values($types);
        }else{
            $category=label($data['category']??'',60);$categories=$policy['catalog_categories']??[];
            if($name==='catalog.categoryDelete'){
                foreach(tenantRows($ctx,'catalog_items') as $item)if((unpackJson($item['price_rules'])['category']??null)===$category)throw new Fault(409,'التصنيف مستخدم في الكتالوج.');
                $categories=array_values(array_diff($categories,[$category]));
            }else $categories=array_values(array_unique([...$categories,$category]));
            $policy['catalog_categories']=$categories;
        }
        $org=$ctx->db->update('org_units',$ctx->org,['booking_policy'=>$policy],$ctx->actor);
        return ['id'=>hex($org['id']),'row_version'=>(int)$org['row_version'],'message'=>'تم حفظ إعدادات الكتالوج.'];
    }
    if(str_starts_with($name,'catalog.media')){
        $item=$ctx->record('catalog_items',$data['item_id']??'');$ctx->must('catalog',$item['unit_id']);
        expectVersion($item,$version);$r=unpackJson($item['price_rules']);
        $key=$data['media_id']??null;
        $themes=array_column($r['media_themes']??[],null,'id');
        if($name==='catalog.mediaTheme'){
            $key=hex(newId());
            $themes[$key]=['id'=>$key,'theme_key'=>choiceValue($data['theme_key']??'',['hall','banquet','royal','romance','reception','garden','ceremony','table']),
              'caption'=>label($data['caption']??'',160),'sort_order'=>boundedInt($data['sort_order']??1,1,10000),'created_at'=>utc()];
        }elseif(!isset($themes[$key])){
            $a=$ctx->record('attachments',$key??'');
            if($a['target_item_id']!==$item['id']||$a['file_purpose']!=='HALL_MEDIA'||$a['state']!=='CLEAN')throw new Fault(422,'الصورة غير متاحة لهذا العنصر.');
            if($name==='catalog.mediaArchive')$ctx->db->update('attachments',$a,['state'=>'ARCHIVED','state_reason'=>'CATALOG_ARCHIVE'],$ctx->actor);
        }
        if($name==='catalog.mediaArchive'){
            unset($themes[$key],$r['media_metadata'][$key]);
            if(($r['cover_media_id']??null)===$key)unset($r['cover_media_id']);
        }elseif($name==='catalog.mediaCover'||!empty($data['is_cover'])){
            $r['cover_media_id']=$key;
            if(isset($themes[$key]))$r['photo']=$themes[$key]['theme_key'];
        }
        $r['media_themes']=array_values($themes);
        $row=$ctx->db->update('catalog_items',$item,['price_rules'=>$r],$ctx->actor);
        return ['id'=>hex($row['id']),'media_id'=>$key,'row_version'=>(int)$row['row_version'],'message'=>'تم حفظ الوسائط.'];
    }
    if($name==='sync.ackConflict'){
        $row=$ctx->record('sync_conflicts',$id);$ctx->must('settings',$row['unit_id']);expectVersion($row,$version);
        if($row['state']!=='OPEN')throw new Fault(409,'سجل التعارض مغلق.');
        $note=label($data['note']??'',700);
        $row=$ctx->db->update('sync_conflicts',$row,['state'=>'DISMISSED','resolution_strategy'=>'ACKNOWLEDGED',
            'resolution_note'=>$note,'resolved_by_user_id'=>$ctx->signedIn()['id'],'resolved_at'=>utc()],$ctx->actor);
        // Acknowledging an incident never changes the authoritative records or signs a receipt.
        audit($ctx->db,'DOMAIN_ACTION',$row['org_id'],$row['unit_id'],$ctx->actor,
            ['action'=>'sync.conflict.acknowledged','conflict_id'=>$id,'note'=>$note]);
        return ['id'=>$id,'row_version'=>(int)$row['row_version'],'message'=>'تم توثيق مراجعة التعارض؛ حالة تسليم الدفعة لم تتغير.'];
    }
    if($name==='settings.runtime'){
        $unit=$ctx->unit(requireId($data['unit_id']??''));$ctx->must('settings',$unit['id']);expectVersion($unit,$version);
        // Only user preferences; never fabricate/alter signed branch authority or live server topology.
        $policy=unpackJson($unit['runtime_policy']??null);
        $policy['label']=label($data['label']??'',120,false);
        $policy['notes']=label($data['notes']??'',500,false);
        $row=$ctx->db->update('org_units',$unit,['runtime_policy'=>$policy],$ctx->actor);
        return ['id'=>hex($row['id']),'row_version'=>(int)$row['row_version'],'message'=>'تم حفظ تفضيلات التشغيل.'];
    }
    if($name==='settings.diagnostic'){
        $ctx->must('settings',$ctx->org['id']);
        $dbCheck=(int)$ctx->db->one('SELECT 1 AS ok')['ok']===1;
        $storage=is_dir($ctx->db->config['storage'])&&is_writable($ctx->db->config['storage']);
        $result=['database'=>$dbCheck,'storage_writable'=>$storage,'driver'=>$ctx->db->mysql?'mysql':'sqlite','php'=>PHP_VERSION,'checked_at'=>utc()];
        $ev=audit($ctx->db,'DOMAIN_ACTION',$ctx->org['id'],$ctx->org['id'],$ctx->actor,['action'=>'settings.diagnostic','result'=>$result],['result_code'=>'DIAGNOSTIC_RUN']);
        return ['id'=>hex($ev['id']),'result'=>$result,'message'=>'تم فحص اتصال قاعدة البيانات والتخزين.'];
    }
    throw new Fault(404,'الإجراء غير متاح.');
}
