"""Only bounded, allowlisted diagnostics from disposable fixture processes."""
import re
STAGES=frozenset(('initialize','launch','ready-probe','schema-user','uuid-probe'))
CATEGORIES=(
    ('auth_requires_secure',r'authentication requires secure connection|public key retrieval|error 2061'),
    ('datadir_not_empty',r'data directory has files in it|data directory.*not empty'),
    ('access_denied',r'access denied|error 1045'),
    ('permission_denied',r'permission denied|access is denied|os error 5\b'),
    ('address_in_use',r'address already in use|bind on tcp/ip port|only one usage of each socket address'),
    ('invalid_option',r'unknown variable|unknown option|unrecognized option'),
    ('missing_dependency',r'dll.*not found|missing.*dll|failed to load.*plugin|cannot load.*plugin|module could not be found'),
    ('datadir_invalid',r'failed to find valid data directory|can.t create/write to file|cannot create directory|data directory.*unusable'),
    ('connection_refused',r'can.t connect to mysql server|connection refused|actively refused'),
    ('server_shutdown',r'shutdown complete|aborting'),
)
def safe_mysql_diagnostic(stage,exit_code,output):
    if stage not in STAGES or (exit_code is not None and type(exit_code) is not int):
        raise ValueError('Invalid fixture diagnostic stage or exit code')
    output=output[-65536:] if isinstance(output,str) else ''
    category=next((name for name,pattern in CATEGORIES if re.search(pattern,output,re.I)), 'unclassified' if output.strip() else 'no_output')
    return {'stage':stage,'exit_code':exit_code,'category':category,'mysql_codes':sorted(set(re.findall(r'\bMY-[0-9]{6}\b',output)))[:20]}
