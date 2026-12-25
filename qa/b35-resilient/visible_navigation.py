"""Navigate using the installed application's real, visible hyperlinks only."""
from urllib.parse import urlsplit, parse_qsl
# Parents are discovery hints only. A missing visible link is not synthesized.
PARENT={
 'policies':'branches-tree','setup':'branches-tree','branch-edit':'branches-tree',
 'roles':'accounts-users','grants':'accounts-users','account-user':'accounts-users','role-permissions':'roles',
 'booking-new':'bookings','booking':'bookings','booking-client':'desk','holds':'bookings','booking-change':'booking',
 'availability':'calendar','blackouts':'calendar',
 'quote':'documents','invoice':'documents','contract':'documents','revisions':'documents','document':'documents',
 'resource-edit':'resources','services':'resources','pricing':'resources','media':'resources',
 'supplier':'suppliers','beneficiaries':'suppliers','tasks':'operations','work-orders':'operations',
 'work':'tasks','work-receive':'operations','event':'operations','readiness':'operations','handover':'operations',
 'event-close':'operations','complaints':'operations','approval':'approvals',
 'accounts':'finance','receipts':'finance','reconciliation':'finance','cash-close':'finance','balances':'finance',
 'expenses':'finance','unapplied':'finance','deposits':'finance','refunds':'finance','supplier-accruals':'finance',
 'payouts':'finance','payout-execution':'finance','ledger':'finance',
 'report-bookings':'reports','report-occupancy':'reports','report-financial':'reports','report-suppliers':'reports','report-operations':'reports',
 'audit-event':'audit','notification-channels':'notifications','notification-delivery':'notifications',
 'sync-conflicts':'sync','sync-errors':'sync','backups':'sync',
 'client-booking':'client-bookings','client-request':'client-bookings','client-change':'client-bookings',
 'supplier-order':'supplier-orders','supplier-progress':'supplier-order',
 'signup':'login','profile':'context',
}
def parts(url):
 frag=urlsplit(url).fragment or ''
 if not frag.startswith('/'):return None,{}
 path,_,query=frag.partition('?')
 return path,dict(parse_qsl(query,keep_blank_values=True))
def find_visible_link(page,path,query=None):
 query=query or {}
 links=page.locator('a[href]:visible')
 for i in range(links.count()):
  link=links.nth(i)
  href=link.get_attribute('href') or ''
  p,q=parts(href)
  if p==path and all(q.get(k)==v for k,v in query.items()):
   return link
 return None
def navigate(page,name,suffix='',trail=None):
 """Return only after selecting a real navigation control or already being on target."""
 path,query=parts('#/'+name+suffix)
 # Booking ID is selected through the actual form. A filter is applied through its form.
 optional_presets={'quote','invoice','contract','receipts','work'}
 if name in optional_presets and not suffix.startswith('/'):
  query={k:v for k,v in query.items() if k!='booking_id'}
 visited=set()
 def reach(p,q,depth):
  current,cq=parts(page.url)
  if current==p and all(cq.get(k)==v for k,v in q.items()):return True
  key=(p,tuple(sorted(q.items())))
  if depth>7 or key in visited:return False
  visited.add(key)
  def click_link():
   target=find_visible_link(page,p,q)
   if target is None:return False
   # Links that open a new tab are handled by the dedicated public portal context.
   if target.get_attribute('target')=='_blank':return False
   try:
    target.click(timeout=6000)
    page.wait_for_function('(expected)=>location.hash.split("?")[0]==="#"+expected',arg=p,timeout=12000)
    if trail is not None:trail.append({'target':p,'method':'visible-link'})
    page.locator('#app').wait_for(state='visible',timeout=10000)
    return True
   except Exception:return False
  if click_link():return True
  menu=page.locator('[data-menu]:visible').first
  if menu.count() and menu.get_attribute('aria-expanded')!='true':
   menu.click(timeout=3000)
   if click_link():return True
   scrim=page.locator('.erp-scrim:visible').first
   if scrim.count():scrim.click(timeout=3000)
  if p=='/profile':
   summary=page.locator('.erp-profile summary:visible').first
   if summary.count():
    summary.click(timeout=3000)
    if click_link():return True
  root=p.split('/')[1]
  if root=='login' and q:
   if reach('/login',{},depth+1) and click_link():return True
  if root=='work' and not p.count('/')>1 and q.get('kind')=='INTERNAL_TASK':
   return reach('/tasks',{},depth+1) # actual task page has work-new button; caller fills form
  parents=[PARENT.get(root)]
  if root=='work':parents+=['work-orders','operations']
  if root=='resource-edit':parents+=['services']
  if root in ('booking-new','booking-change') and p.count('/')>1:
   parents=[('booking/'+p.split('/')[-1])]+parents
  if root=='supplier-progress' and p.count('/')>1:
   parents=[('supplier-order/'+p.split('/')[-1])]+parents
  if root=='client-request' and p.count('/')>1:
   parents=[('client-booking/'+p.split('/')[-1])]+parents
  for parent in dict.fromkeys(x for x in parents if x):
   if reach('/'+parent,{},depth+1) and click_link():return True
  return False
 if not reach(path,query,0):
  raise AssertionError('No reachable visible navigation control for '+name+(suffix.split('?')[0] if suffix.startswith('/') else ''))
 return parts(page.url)[0]
