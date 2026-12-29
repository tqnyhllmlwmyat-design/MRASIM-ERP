"""HTTP helper for isolated test fixtures. Never logs credentials or recovery tokens."""
import http.cookiejar
import json
import os
import urllib.request
import urllib.error
import uuid
BASE = f"http://127.0.0.1:{os.environ['QA_HTTP']}/api.php?r="
PASSWORD = os.environ["QA_OWNER_PASSWORD"]
class Client:
    def __init__(self,base=None):
        self.base=base or BASE
        self.cookies=http.cookiejar.CookieJar()
        self.opener=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cookies))
    def request(self, route, body=None, csrf=None):
        h={"Accept":"application/json"}
        if body is not None:
            h.update({"Content-Type":"application/json","X-CSRF-Token":csrf or ""})
        req=urllib.request.Request(self.base+route, data=None if body is None else json.dumps(body).encode(), headers=h)
        try:
            with self.opener.open(req,timeout=40) as result: return result.status,json.load(result)
        except urllib.error.HTTPError as err:
            return err.code,json.load(err)
    def session(self):
        status,body=self.request("session"); assert status==200,"session failed"; return body["data"]
    def action(self,name,data=None,expected=200):
        status,body=self.request("action",{"action":name,"data":data or {},"requestId":uuid.uuid4().hex},self.session()["csrf"])
        assert status==expected,f"{name}: expected {expected}; got {status}"
        return body.get("data",{})
    def login(self,name,password=PASSWORD,remember=False,expected=200):
        self.action("auth.login",{"email":name,"password":password,"remember":remember},expected)
        return self.session().get("user")
    def command(self,name,data=None,id=None,version=None,expected=200):
        status,body=self.request("modular-sync",{"command":name,"data":data or {},"id":id,"version":version,"requestId":uuid.uuid4().hex},self.session()["csrf"])
        assert status==expected,f"{name}: expected {expected}; got {status}"
        return body.get("data",{})
    def db(self):
        st,b=self.request("modular-db"); assert st==200; return b["data"]
    def row(self,name,id):
        return next(x for x in self.db()[name] if x["id"]==id)
