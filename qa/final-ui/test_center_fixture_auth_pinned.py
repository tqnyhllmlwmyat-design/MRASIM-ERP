"""Engineering reproduction only. Exact Build43 installed binaries; no product business DB."""
import hashlib,json,os,pathlib,re,secrets,shutil,socket,subprocess,sys,tempfile,time
root=pathlib.Path(os.environ['ProgramFiles'])/'MRASIM'
runtime=root/'runtime'/'mysql';mysql=runtime/'bin'/'mysql.exe';mysqld=runtime/'bin'/'mysqld.exe';admin=runtime/'bin'/'mysqladmin.exe';php=root/'runtime'/'php'/'php.exe';ini=php.parent/'php.ini'
assert all(p.is_file() for p in (mysql,mysqld,admin,php,ini)) and not (pathlib.Path(os.environ['LOCALAPPDATA'])/'MRASIM').exists()
def run(args,**kwargs):
    return subprocess.run(list(map(str,args)),cwd=runtime,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',errors='replace',timeout=120,**kwargs)
def codes(r):
    return sorted(set(re.findall(r'\bERROR ([0-9]{4})\b',r.stdout+'\n'+r.stderr)))
def available(port):
    with socket.socket() as s:
        try:s.bind(('127.0.0.1',port));return True
        except OSError:return False
port=44306;assert available(port)
with tempfile.TemporaryDirectory(prefix='mrasim-auth-repro-',dir=os.environ['RUNNER_TEMP']) as temp:
    d=pathlib.Path(temp);datadir=d/'db';datadir.mkdir()
    common=['--no-defaults','--basedir='+str(runtime),'--datadir='+str(datadir)]
    assert run([mysqld,*common,'--initialize-insecure','--console']).returncode==0
    log=(d/'mysql.log').open('wb')
    p=subprocess.Popen([str(mysqld),*common,'--port='+str(port),'--bind-address=127.0.0.1','--mysqlx=OFF','--skip-log-bin','--console'],cwd=runtime,stdout=log,stderr=subprocess.STDOUT)
    cli=[mysql,'--no-defaults','--protocol=TCP','--host=127.0.0.1','--port='+str(port)]
    mysql_env=dict(os.environ);mysql_env.pop('MYSQL_PWD',None)
    pwd='Fixture!'+secrets.token_hex(24);rootpwd=secrets.token_hex(24)
    try:
        root_cmd=cli+['--user=root','--skip-password','--ssl-mode=DISABLED','--batch','--skip-column-names']
        for _ in range(60):
            if p.poll() is not None:raise RuntimeError('Isolated fixture MySQL exited')
            r=run(root_cmd,input='SELECT 1;\n',env=mysql_env)
            if r.returncode==0:break
            time.sleep(1)
        else:raise RuntimeError('Isolated fixture MySQL readiness timeout')
        sql=("CREATE DATABASE transport CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;\n"
             "CREATE USER 'fixture_qa'@'127.0.0.1' IDENTIFIED BY '"+pwd+"';\n"
             "CREATE USER 'fixture_qa'@'localhost' IDENTIFIED BY '"+pwd+"';\n"
             "GRANT ALL PRIVILEGES ON transport.* TO 'fixture_qa'@'127.0.0.1';\n"
             "GRANT ALL PRIVILEGES ON transport.* TO 'fixture_qa'@'localhost';\n"
             "ALTER USER 'root'@'localhost' IDENTIFIED BY '"+rootpwd+"';\n")
        assert run(root_cmd,input=sql,env=mysql_env).returncode==0
        local=dict(mysql_env,MYSQL_PWD=pwd)
        original=run(cli+['--user=fixture_qa','--ssl-mode=DISABLED','--batch','--skip-column-names','transport'],input='SELECT @@server_uuid;\n',env=local)
        result={'source_scope':'ENGINEERING_EXTERNAL_FIXTURE_AUTH_REPRO_ONLY','mysql_version':re.search(r'\bVer\s+(\d+\.\d+\.\d+)',run([mysql,'--version']).stdout).group(1), 'original_exit':original.returncode,'original_sql_errors':codes(original),'original_requires_secure_connection':bool(re.search('secure connection|public key retrieval|authentication requires',original.stderr,re.I))}
        print('Original isolated fixture probe exit:',original.returncode,'SQL errors:',codes(original),'secure-auth clue:',result['original_requires_secure_connection'],flush=True)
        assert original.returncode!=0 and result['original_sql_errors']==['2061'] and result['original_requires_secure_connection'],'Exact original fixture auth fault not reproduced'
        ca=datadir/'ca.pem';assert ca.is_file() and ca.stat().st_size>0
        secure=cli+['--user=fixture_qa','--ssl-mode=VERIFY_CA','--ssl-ca='+str(ca),'--batch','--skip-column-names','transport']
        fixed=run(secure,input="SELECT @@server_uuid;\nSHOW SESSION STATUS LIKE 'Ssl_cipher';\n",env=local)
        assert fixed.returncode==0
        rows=fixed.stdout.strip().splitlines()
        assert len(rows)==2 and re.fullmatch(r'[a-f0-9-]{36}',rows[0]) and rows[1].startswith('Ssl_cipher\t') and len(rows[1].split('\t')[1])>0
        result.update(tls_probe_pass=True,tls_cipher_present=True,uuid_sha256=hashlib.sha256(rows[0].encode()).hexdigest())
        wrong=run(secure,input='SELECT @@server_uuid;\n',env=dict(mysql_env,MYSQL_PWD=pwd+'wrong'))
        assert wrong.returncode!=0 and codes(wrong)==['1045']
        result['wrong_password_denied']=True
        invalid_ca=d/'invalid-ca.pem';invalid_ca.write_text('invalid certificate',encoding='ascii')
        badca=run([z if not str(z).startswith('--ssl-ca=') else '--ssl-ca='+str(invalid_ca) for z in secure],input='SELECT @@server_uuid;\n',env=local)
        assert badca.returncode!=0
        result['invalid_ca_denied']=True
        # Exact installed PHP Database class, same fixture read only and warmed auth cache.
        env=dict(mysql_env,QA_INSTALLED_ROOT=str(root),QA_REMOTE_DB_PASSWORD=pwd)
        phpscript="require getenv('QA_INSTALLED_ROOT').'/app/Core.php'; $d=new Database(['db_dsn'=>'mysql:host=127.0.0.1;port=44306;dbname=transport;charset=utf8mb4','db_user'=>'fixture_qa','db_password'=>getenv('QA_REMOTE_DB_PASSWORD')]); echo hash('sha256',$d->pdo->query('SELECT @@server_uuid')->fetchColumn());"
        pp=subprocess.run([str(php),'-c',str(ini),'-r',phpscript],cwd=php.parent,env=env,capture_output=True,text=True,timeout=30)
        assert pp.returncode==0 and pp.stdout.strip()==result['uuid_sha256'],'Exact fixture Database PDO connection did not match verified UUID'
        result['actual_installed_php_database_probe_pass']=True
        pathlib.Path(sys.argv[1]).write_text(json.dumps(result,indent=2),encoding='utf-8')
        print('PASS exact original insecure auth fault and trusted per-fixture CA TLS; wrong password denied; exact installed PHP Database same UUID')
    finally:
        try:run([admin,'--no-defaults','--protocol=TCP','--host=127.0.0.1','--port='+str(port),'--user=root','--ssl-mode=VERIFY_CA','--ssl-ca='+str(datadir/'ca.pem'),'shutdown'],env=dict(mysql_env,MYSQL_PWD=rootpwd))
        except Exception:pass
        try:p.wait(timeout=30)
        except subprocess.TimeoutExpired:
            p.terminate()
            try:p.wait(timeout=20)
            except subprocess.TimeoutExpired:p.kill();p.wait()
        log.close()
        # Windows may hold redo-file handles briefly after the exact child
        # exits. Retry deletion only beneath our unique disposable fixture.
        for attempt in range(30):
            try:shutil.rmtree(d);break
            except FileNotFoundError:break
            except OSError:
                if attempt==29:raise
                time.sleep(1)
