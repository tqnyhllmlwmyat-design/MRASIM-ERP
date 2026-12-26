"""Installed standalone catalog expansion. All business writes are genuine owner/customer UI controls."""
import datetime,secrets
from evidence import visible_start,visible_end
from playwright.sync_api import expect

def run_expanded_catalog(h,targeted_only=False):
    page, browser, out, base=[h[k] for k in ('page','browser','out','base')]
    route,click,dialog,fill,choose,submit,row,catalog=[h[k] for k in ('route','click','wait_dialog','fill','choose','submit','row','catalog')]
    proof={};guest=None;phase='owner-preparation'
    def checkpoint(value):
        nonlocal phase
        phase=value;print('CATALOG TARGET CHECKPOINT '+value,flush=True)
    def case(p,id,fn):
        ev=visible_start(p,out,id,'catalog-expanded')
        try:
            actions=fn();visible_end(p,out,ev,True,actions,{});proof[id]=True
        except Exception:
            visible_end(p,out,ev,False,[],{});proof[id]=False;raise
    try:
        h['login_owner']()
        def publish():
            # New actual second branch, with independent branch code and uniquely named hall/offer/package.
            route('branch-edit');click('branch-save');f=dialog()
            fill(f,'display_name','فرع الدليل الثاني');fill(f,'unit_code','CATALOGB44');f.locator('[name=public_listing]').check();submit(f)
            b=row('branches','unit_code','CATALOGB44');a=row('branches','unit_code','DEMOB')
            ha=row('items','item_code','DEMOHALL')
            # Existing real role journey has already published A. Explicitly create and publish each new item.
            hb=catalog('HALL','قاعة الدليل الثانية','CATALOGH44',70000,80,branch_id=b['id'],publish=True)
            oa=catalog('SERVICE','عرض ألف الموحد','CATALOGO44A',15000,branch_id=a['id'],publish=True,offering='OFFER')
            ob=catalog('SERVICE','عرض باء الموحد','CATALOGO44B',16000,branch_id=b['id'],publish=True,offering='OFFER')
            pb=catalog('SERVICE','باقة باء الموحدة','CATALOGP44B',17000,branch_id=b['id'],publish=True,offering='PACKAGE')
            sb=catalog('SERVICE','خدمة باء الموحدة','CATALOGS44B',1800,branch_id=b['id'],publish=True)
            h['_catalog_fixture']={'a':a,'b':b,'ha':ha,'hb':hb,'oa':oa,'ob':ob,'pb':pb,'sb':sb}
            assert ob['price_rules']['offering']=='OFFER' and pb['price_rules']['offering']=='PACKAGE'
            assert all(int(item['is_public'])==1 for item in (ha,hb,oa,ob,pb,sb))
            return ['visible branch creation','visible catalog.save OFFER/PACKAGE/SERVICE/HALL','visible publication']
        if targeted_only:
            publish();page.screenshot(path=str(out/'targeted-catalog-visible-owner-fixtures.png'));checkpoint('owner-published-two-branches')
        else:case(page,'catalog:owner-two-branch-publish',publish)
        x=h['_catalog_fixture']
        public=page.locator('a[href="#/home"]:visible').first
        public.wait_for(state='visible',timeout=15000)
        guest=browser.new_context(viewport={'width':1440,'height':1000});g=guest.new_page();g.goto(base+'/'+public.get_attribute('href'));g.bring_to_front()
        def enter():
            g.get_by_role('link',name='دليل المنشأة',exact=True).first.click(timeout=25000)
            g.locator('[data-p-catalog]').wait_for(state='visible',timeout=25000)
        def public_filters():
            enter();area=g.locator('[data-p-catalog]')
            for item,branch in [(x['ha'],x['a']),(x['hb'],x['b']),(x['oa'],x['a']),(x['ob'],x['b']),(x['pb'],x['b']),(x['sb'],x['b'])]:
                card=area.locator('[data-p-catalog-item="'+item['id']+'"]');expect(card).to_contain_text(item['name']);expect(card).to_contain_text(branch['display_name'])
            def filters(values):
                form=g.locator('form[data-p-form=catalog-search]')
                for key,v in values.items():
                    f=form.locator('[name='+key+']');f.fill(v) if key=='q' else f.select_option(v)
                form.locator('button[type=submit]').click()
            def reset():g.get_by_role('link',name='إعادة ضبط الفلاتر').click()
            filters({'type':'OFFER','branch':x['b']['id']});expect(area.locator('[data-p-catalog-item="'+x['ob']['id']+'"]')).to_be_visible();expect(area.locator('[data-p-catalog-item="'+x['oa']['id']+'"]')).to_have_count(0)
            reset();filters({'type':'PACKAGE','branch':x['b']['id']});expect(area.locator('[data-p-catalog-item="'+x['pb']['id']+'"]')).to_be_visible();expect(area.locator('[data-p-catalog-item="'+x['ob']['id']+'"]')).to_have_count(0)
            reset();filters({'q':'خدمة باء الموحدة','type':'SERVICE'});expect(area.locator('[data-p-catalog-item="'+x['sb']['id']+'"]')).to_be_visible();expect(area.locator('[data-p-catalog-item="'+x['oa']['id']+'"]')).to_have_count(0)
            reset();filters({'branch':x['b']['id'],'hall':x['hb']['id']});expect(area.locator('[data-p-catalog-item="'+x['hb']['id']+'"]')).to_be_visible();expect(area.locator('[data-p-catalog-item="'+x['ha']['id']+'"]')).to_have_count(0)
            reset();expect(area.locator('[data-p-catalog-item="'+x['oa']['id']+'"]')).to_be_visible();expect(area.locator('[data-p-catalog-item="'+x['ob']['id']+'"]')).to_be_visible()
            return ['visible public catalog entry','type/branch/search/hall filters','reset all filters']
        if targeted_only:enter();checkpoint('visible-public-catalog')
        else:case(g,'catalog:public-all-search-filter',public_filters)
        def responsive():
            for width in (1440,430,390):
                g.set_viewport_size({'width':width,'height':900});g.wait_for_timeout(400)
                assert g.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
                expect(g.locator('form[data-p-form=catalog-search]')).to_be_visible()
                expect(g.locator('[data-p-catalog-item="'+x['ob']['id']+'"]')).to_be_visible()
                g.screenshot(path=str(out/('catalog-installed-'+str(width)+'.png')),full_page=True)
            return ['actual desktop and narrow viewport geometry','visible controls and all results']
        if not targeted_only:case(g,'catalog:responsive-no-overflow',responsive)
        g.set_viewport_size({'width':1440,'height':1000})
        def booking():
            checkpoint('public-visible-account-icon')
            account=g.get_by_role('link',name='حسابي',exact=True).first
            expect(account).to_be_visible(timeout=20000);assert account.get_attribute('href')=='#/login?mode=customer';account.click(timeout=20000)
            g.locator('form[data-p-form=login]').wait_for(state='visible',timeout=20000)
            checkpoint('customer-login-screen')
            g.locator('a[href^="#/signup"]:visible').first.click(timeout=20000)
            f=g.locator('form[data-p-form=signup]');f.locator('[name=display_name]').fill('عميل دليل 44');f.locator('[name=email]').fill('catalog44customer');f.locator('[name=phone]').fill('+967777009944');f.locator('[name=password]').fill('QaCatalog!'+secrets.token_hex(16));f.locator('button[type=submit]').click()
            checkpoint('customer-signup-submitted-once')
            psite=g.locator('.p-private-site:visible').first;psite.wait_for(state='visible',timeout=30000);psite.click();enter();checkpoint('customer-returned-to-catalog')
            card=g.locator('[data-p-catalog-item="'+x['ob']['id']+'"]');card.get_by_role('link',name='التفاصيل').click();g.get_by_role('link',name='أضف إلى طلب حجز').click();checkpoint('visible-offer-booking-form')
            f=g.locator('form[data-p-form=booking-request]');f.locator('[name=resource_id]').select_option(x['hb']['id']);expect(f.locator('[name=package_id]')).to_have_value(x['ob']['id'])
            assert x['ha']['id'] not in f.locator('[name=resource_id] option').evaluate_all('(opts)=>opts.map(o=>o.value)')
            checkpoint('correct-compatible-hall-selected')
            day=(datetime.date.today()+datetime.timedelta(days=48)).isoformat()
            f.locator('[name=start]').fill(day+'T17:00');f.locator('[name=end]').fill(day+'T22:00');f.locator('[name=expected_guests]').fill('20');f.locator('[name=note]').fill('مسودة دليل الفرع الثاني من الواجهة')
            checkpoint('submit-draft-once');f.locator('button[data-mode=draft]').click();g.wait_for_url('**/#/client-booking/*',timeout=30000)
            expect(g.locator('body')).to_contain_text(x['hb']['name']);expect(g.locator('body')).to_contain_text('مسودة')
            # Read-only rendered app state corroborates the persisted branch/resource, never mutates.
            id=g.url.split('#/client-booking/',1)[1].split('?',1)[0]
            actual=g.evaluate("async id=>(await import('/js/shared.js')).state.data.bookings.find(b=>b.id===id)",id)
            assert actual and actual['unit_id']==x['b']['id'] and actual['state']=='DRAFT'
            checkpoint('persisted-correct-branch-draft')
            return ['visible customer signup','visible offer detail & compatible hall','visible draft save and actual persisted branch readback']
        case(g,'catalog:correct-branch-booking',booking)
    except Exception as exc:
        proof['failure']=type(exc).__name__;proof['failure_phase']=phase;print('CATALOG TARGET FAIL '+phase+' '+type(exc).__name__,flush=True)
    finally:
        if guest:guest.close()
        page.bring_to_front()
    required=('catalog:correct-branch-booking',) if targeted_only else ('catalog:owner-two-branch-publish','catalog:public-all-search-filter','catalog:responsive-no-overflow','catalog:correct-branch-booking')
    return {'accepted':all(proof.get(k) is True for k in required),'cases':proof,'targeted_only':targeted_only}
