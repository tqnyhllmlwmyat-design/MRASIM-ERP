"""Persisted management/document/media/report acceptance against the real API."""
import base64
import datetime as dt
import json
from pathlib import Path
import urllib.request

def exercise(owner,branch):
    checks=[]
    def check(value,label):
        assert value,label
        checks.append(label);print('PASS',label,flush=True)
    def state():
        code,result=owner.call('state');assert code==200
        return result['data']
    def row(collection,record):
        return next(r for r in state()[collection] if r['id']==record)
    def change(action,collection,record,payload):
        current=row(collection,record)
        owner.require(action,payload,record,current['row_version'])
        return row(collection,record)
    owner.require('org.update',{'customers':True,'suppliers':True});owner.refresh()
    new_branch=owner.require('branch.save',{'display_name':'QA CRUD branch','unit_code':'QACRUD'})['id']
    check(change('branch.save','branches',new_branch,{'display_name':'QA branch edited'})['display_name']=='QA branch edited','branch create/edit persists')
    check(change('branch.save','branches',new_branch,{'state':'ARCHIVED'})['state']=='ARCHIVED','unused branch archives')
    hall=None
    for kind in ['HALL','SERVICE','AMENITY','EXCLUSIVE_ASSET']:
        record=owner.require('catalog.save',{'unit_id':branch,'name':'QA '+kind,'item_code':'CRUD'+kind.replace('_',''),'item_kind':kind,'capacity':50,'base_price':120})['id']
        check(change('catalog.save','items',record,{'name':'Edited '+kind,'base_price':150})['name']=='Edited '+kind,kind+' create/edit persists')
        if kind=='HALL':hall=record
        else:check(change('catalog.save','items',record,{'state':'ARCHIVED'})['state']=='ARCHIVED',kind+' archives')
    supplier=owner.require('supplier.save',{'managing_unit_id':branch,'supplier_name':'QA supplier','supplier_code':'CRUDSUP','service_tags':['FLOWERS']})['id']
    check(change('supplier.save','suppliers',supplier,{'supplier_name':'Edited supplier'})['supplier_name']=='Edited supplier','supplier create/edit persists')
    check(change('supplier.save','suppliers',supplier,{'state':'ARCHIVED'})['state']=='ARCHIVED','supplier archives')
    role=owner.require('role.save',{'label':'QA temporary role','role_code':'CRUDROLE','permissions':['reports']})['id']
    check(change('role.save','roles',role,{'label':'Edited role'})['label']=='Edited role','role create/edit persists')
    check(change('role.save','roles',role,{'state':'ARCHIVED'})['state']=='ARCHIVED','role archives')
    start=(dt.datetime.now(dt.timezone.utc)+dt.timedelta(days=9)).replace(microsecond=0)
    fmt=lambda value:value.strftime('%Y-%m-%dT%H:%M:%SZ')
    payload={'resource_id':hall,'start':fmt(start),'end':fmt(start+dt.timedelta(hours=2)),'source_channel':'DESK','draft':False,'customer_name':'عميل اختبار','phone':'777000001','event_type':'WEDDING'}
    booking=owner.require('booking.create',payload)
    # Documents have their own state/version lifecycle and cannot be rewritten after issue.
    quote=owner.require('document.create',{'booking_id':booking['id'],'doc_kind':'QUOTE','currency_code':'YER-OLD',
        'due_at':(dt.datetime.now()+dt.timedelta(days=2)).strftime('%Y-%m-%dT16:00')})
    edited=owner.require('document.edit',{},quote['id'],quote['row_version'])
    issued=owner.require('document.issue',{},edited['id'],edited['row_version'])
    check(issued['state']=='ISSUED','quote create/edit/issue')
    revised=owner.require('document.revise',{'reason':'QA new revision'},issued['id'],issued['row_version'])
    check(revised['id']!=issued['id'],'quote revision preserves original')
    voided=owner.require('document.void',{'reason':'QA cancelled draft'},revised['id'],revised['row_version'])
    check(voided['state']=='VOIDED','draft document void')
    png=base64.b64encode((Path('src/public/icons/icon-192.png')).read_bytes()).decode()
    media=owner.require('attachment.upload',{'target_type':'item','target_id':hall,'file_purpose':'HALL_MEDIA','name':'قاعة.png','content':png})
    check(any(a['id']==media['id'] for a in state()['attachments']),'real image attachment persists')
    check(owner.action('attachment.upload',{'target_type':'item','target_id':hall,'file_purpose':'HALL_MEDIA','name':'bad.png','content':base64.b64encode(b'not an image').decode()})[0]==422,'invalid image rejected')
    blocked=owner.require('calendar.block',{'resource_id':hall,'start':fmt(start+dt.timedelta(days=1)),'end':fmt(start+dt.timedelta(days=1,hours=2)),'reason':'QA maintenance'})
    released=owner.require('calendar.release',{'reason':'QA complete'},blocked['id'],blocked['row_version'])
    check(released['state']=='RELEASED','calendar blackout create/release')
    cancelled=owner.require('booking.cancel',{'reason':'QA cancellation'},booking['id'],row('bookings',booking['id'])['row_version'])
    check(cancelled['state']=='CANCELLED','booking cancellation persists')
    for kind in ['bookings','occupancy','financial','suppliers','operations','cash','audit']:
        for format in ['html','csv']:
            url=owner.base.split('/api.php')[0]+f'/print.php?type=report&report={kind}'+('&format=csv' if format=='csv' else '')
            with owner.opener.open(url,timeout=25) as response:
                content=response.read();check(response.status==200 and len(content)>0,f'{kind} report {format}')
    check(len(state()['audit'])>0,'audit records available')
    Path('reports/domain-acceptance.json').write_text(json.dumps({'source':'real PHP/MySQL API','checks':checks},ensure_ascii=False,indent=2))
