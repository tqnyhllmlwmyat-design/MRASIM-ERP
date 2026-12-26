import {esc} from './shared.js';
import {panel,table,action,count,displayDate} from './admin-screens.js';

/** Read-only status of an independent branch server, not browser draft sync. */
export function branchSyncPanel(status) {
    if (!status || typeof status !== 'object') return '';
    const active=status.runtime_active===true;
    const nodes=Array.isArray(status.nodes)?status.nodes:[];
    const authority=Array.isArray(status.authority)?status.authority:[];
    const stamped=value=>value?displayDate(value,true):'—';
    const identifier=value=>'<code dir="ltr">'+esc(value)+'</code>';
    const controls=active&&status.manual_sync_allowed===true?action('gov-branch-sync','مزامنة خوادم الفروع الآن','','sync','erp-primary'):'';
    const counts=status.outbox||{}, inbox=status.inbox||{}, policy=status.global_policy||{};
    const policyLabel=policy.status==='APPLIED'?'سياسة مركزية موثقة ومطبقة محليًا':policy.status==='UNVERIFIED'?'تعذر إثبات آخر سياسة محلية':'بانتظار سياسة مركزية موثقة';
    const body='<div data-branch-sync-status aria-live="polite">'
      +'<p><strong>'+esc(active?(status.mode==='CENTRAL_FENCED'?'خادم الاستقبال المركزي مؤكد المرجعية':'المزامنة بين الخوادم مفعّلة'):'المزامنة المستقلة بين الخوادم غير مفعّلة')+'</strong></p>'
      +'<p>'+esc(active?(status.mode==='CENTRAL_FENCED'?'تم تقييد كتابة المركز، والاستقبال متاح للمرسلين الموثّقين. هذا لا يثبت تفعيل أو اتصال أي فرع بعيد.':'القيم أدناه مأخوذة من سجل هذا الخادم المحلي فقط.'):'مرحلة تجهيز الهوية والصلاحية فقط. تسجيل الهوية أو إعداد الربط لا يعني تفعيل المزامنة أو إثبات اتصال فرع بعيد.')+'</p>'
      +(status.mode==='BRANCH_ACTIVE'?'<p>التفويض المحلي موثّق حتى: '+esc(stamped(status.lease_expires_at))+'؛ المزامنة تثبت فقط بإقرار المركز.</p>':'')
      +(status.mode==='BRANCH_ACTIVE'?'<p><strong>سياسة البوابات العالمية: '+esc(policyLabel)+'</strong>'
        +(policy.status==='APPLIED'?'، إصدار الجذر '+count(policy.root_version)+'، إصدار الفرع '+count(policy.branch_version)+'، وقت التطبيق '+esc(stamped(policy.applied_at)):'')
        +'؛ هذا سجل محلي ولا يثبت اتصال المركز أو حداثة السياسة الآن.</p>':'')
      +'<h3>هويات خوادم الفروع المسجلة</h3>'
      +table(['الفرع','معرّف الخادم','الحالة','وقت التسجيل'],nodes.map(n=>[esc(n.branch_name||n.branch),identifier(n.node),esc(n.state==='STAGED'?'مجهّز فقط':'غير معروف'),stamped(n.recorded_at)]),{empty:'لا توجد هويات خوادم فروع مسجلة'})
      +'<h3>سجل تجهيز صلاحية الخادم المحلي</h3>'
      +table(['الوحدة','معرّف الخادم','المراجعة','العهد','الحالة'],authority.map(a=>[esc(a.branch_name||a.partition),identifier(a.node),count(a.revision),count(a.epoch),esc(a.node===status.local_node&&status.mode==='BRANCH_ACTIVE'?'مرجعية محلية مفعّلة ومقيّدة بالمهلة':a.state==='STAGED'?'مجهّز فقط، دون صلاحية كتابة':'غير معروف')]),{empty:'لا توجد صلاحيات خادم مجهّزة في السجل المحلي'})
      +'<h3>طابور إرسال الخادم المحلي</h3>'
      +table(['بانتظار الإقرار','أُقرّ استلامها','آخر إقرار موثّق','دفعات واردة مطبّقة','آخر تطبيق وارد'],[[count(counts.pending),count(counts.acknowledged),stamped(counts.last_receipt_at),count(inbox.applied),stamped(inbox.last_applied_at)]])
      +'<p>الإقرار المعروض هو ما سُجّل بعد التحقق وقت الاستلام؛ ليس اختبار اتصال حيّاً. الأخطاء: '+esc(status.errors===null?'لا يتوفر سجل أخطاء مستقل موثّق بعد.':String(status.errors))+'</p>'
      +'<p>طابور مسودات المتصفح منفصل عن هذا السجل، ولا يثبت مزامنة خوادم فروع مستقلة.</p></div>';
    return panel('مزامنة خوادم الفروع المستقلة',body,controls);
}
