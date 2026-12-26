"""Navigate using the installed application's real, visible hyperlinks only."""
from urllib.parse import urlsplit, parse_qsl
import json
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
def visible_links(page,path,query=None,scope=None):
 query=query or {}
 links=(scope or page).locator('a[href]:visible')
 # Snapshot just the visible hrefs. Re-query by href, not a changing nth index.
 for href in dict.fromkeys(links.evaluate_all("(nodes)=>nodes.map(a=>a.getAttribute('href'))")):
  p,q=parts(href or '')
  if p==path and all(q.get(k)==v for k,v in query.items()):
   for link in (scope or page).locator('a[href='+json.dumps(href,ensure_ascii=False)+']:visible').all():
    if link.is_visible():yield link

def close_mobile_drawer(page):
 scrim=page.locator('.erp-scrim:visible').first
 drawer=page.locator('#erp-side')
 if not scrim.count():
  drawer.wait_for(state='hidden',timeout=5000);return
 # A right-hand drawer covers the scrim center. Click an exposed strip instead.
 box=scrim.bounding_box()
 side=drawer.bounding_box()
 if not box or not side:raise AssertionError('Visible drawer geometry missing')
 left=side['x']-box['x']
 right=box['x']+box['width']-side['x']-side['width']
 if max(left,right)<=3:raise AssertionError('No exposed backdrop outside drawer')
 absolute_x=box['x']+left/2 if left>=right else side['x']+side['width']+right/2
 scrim.click(position={'x':absolute_x-box['x'],'y':box['height']/2},timeout=5000)
 drawer.wait_for(state='hidden',timeout=5000)

def find_visible_link(page,path,query=None):
 return next(visible_links(page,path,query),None)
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
  def click_link(scope=None):
   for target in visible_links(page,p,q,scope):
    # Links that open a new tab are handled by the dedicated public portal context.
    if target.get_attribute('target')=='_blank':continue
    try:
     target.scroll_into_view_if_needed(timeout=3000)
     target.click(timeout=6000)
     page.wait_for_function("""([expected,query])=>{const [path,search='']=location.hash.slice(1).split('?');const actual=new URLSearchParams(search);return path===expected&&Object.entries(query).every(([k,v])=>actual.get(k)===v)}""",arg=[p,q],timeout=12000)
     if trail is not None:trail.append({'target':p,'method':'visible-link'})
     page.locator('#app').wait_for(state='visible',timeout=10000)
     return True
    except Exception:continue
   return False
  # The drawer has a CSS transition. Do not inspect its links before visibility;
  # doing so made the previous mobile inventory report almost every screen absent.
  menu=page.locator('[data-menu]:visible').first
  drawer=page.locator('#erp-side')
  if menu.count():
   menu=page.locator('[data-menu]').first
   if menu.get_attribute('aria-expanded')=='true':
    try:drawer.wait_for(state='visible',timeout=4000)
    except Exception:pass
    if click_link(drawer):return True
    close_mobile_drawer(page)
   if click_link():return True
   menu.click(timeout=5000)
   drawer.wait_for(state='visible',timeout=5000)
   if click_link(drawer):return True
   close_mobile_drawer(page)
  elif click_link():return True
  public_menu=page.locator('[data-p-action="drawer"]:visible').first
  if public_menu.count():
   try:
    public_menu.click(timeout=3000)
    sheet=page.locator('dialog[open]').first
    sheet.wait_for(state='visible',timeout=5000)
    if click_link(sheet):return True
    close=sheet.locator('[data-p-action="sheet-close"]:visible').first
    if close.count():close.click(timeout=3000)
   except Exception:pass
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
  if root in ('booking-new','booking-change','booking-client','event') and p.count('/')>1:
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
