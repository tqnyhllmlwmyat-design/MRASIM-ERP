"""Compare installed schema inventory using the actual application PDO connection."""
import os, subprocess
subprocess.run(["php", "qa/build47/schema-check.php"], check=True, env=os.environ)
