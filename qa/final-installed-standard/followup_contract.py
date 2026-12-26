"""Evidence helpers shared by the actual Windows QA driver and offline regressions."""
import hashlib
import json

def business_fingerprint(data):
    # Server time, session refresh and connection telemetry change on reads.
    # Audit, deliveries, grants, ledgers and business records are not ignored.
    volatile={'server_utc','session','authRecords','deployment'}
    if not isinstance(data,dict) or not any(k in data for k in ('bookings','branches','users')):
        return None
    relevant={k:v for k,v in data.items() if k not in volatile}
    return hashlib.sha256(json.dumps(relevant,sort_keys=True,ensure_ascii=False).encode()).hexdigest()

def all_roles_passed(results):
    return isinstance(results,dict) and len(results)==6 and all(v is True for v in results.values())

def open_invite_form(page, route, click, wait_dialog):
    # The list provides a navigation link, not the invite transaction button.
    route('accounts-users')
    link=page.locator('a[href="#/account-user"]:visible').first
    link.wait_for(state='visible',timeout=12000)
    link.click(timeout=12000)
    page.wait_for_url('**/#/account-user',timeout=12000)
    click('invite')
    return wait_dialog()


def open_supplier_order_form(route, click, wait_dialog):
    # Supplier orders list has a visible navigation link, not the work-new transaction.
    route('work-orders')
    route('work','?kind=SUPPLIER_ORDER')
    click('work-new')
    return wait_dialog()
