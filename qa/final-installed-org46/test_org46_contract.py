import copy,unittest
from org46_contract import EXACT_CANDIDATE,EXACT_RECEIPT,exact_candidate,exact_receipt_meta
class ExactBuild46(unittest.TestCase):
 def test_exact_build46_positive(self):self.assertEqual(exact_candidate(dict(EXACT_CANDIDATE)),EXACT_CANDIDATE)
 def test_older_wrong_source_archive_exe_negative(self):
  for key,value in [('build_run_id',51931417077),('build_commit','67c2b9b22f35f53a7c5493754dad8ca3031c77de'),('build_tree','1ea891598719b17aead99f88aefd9058b4b393dc'),('artifact_id',17905678207),('zip_bytes',1),('zip_sha256','0'*64),('exe_bytes',1),('exe_sha256','0'*64),('exe_member','other/MRASIM_Setup_Offline_QA.exe')]:
   c=dict(EXACT_CANDIDATE);c[key]=value
   with self.subTest(key=key),self.assertRaises(ValueError):exact_candidate(c)
 def receipt(self):
  return dict(EXACT_RECEIPT,expired=False,workflow_run={'id':EXACT_CANDIDATE['build_run_id'],'head_sha':EXACT_CANDIDATE['build_commit'],'head_branch':'release/mrasim-attachment-final'})
 def test_exact_receipt_positive(self):self.assertEqual(exact_receipt_meta(self.receipt())['id'],EXACT_RECEIPT['id'])
 def test_old_wrong_expired_receipt_negative(self):
  for key,value in [('id',17890900011),('size_in_bytes',729),('digest','sha256:'+'0'*64),('expired',True),('workflow_run',{'id':51931417077,'head_sha':'0'*40,'head_branch':'release/mrasim-corrected-final'})]:
   r=self.receipt();r[key]=value
   with self.subTest(key=key),self.assertRaises(ValueError):exact_receipt_meta(r)
if __name__=='__main__':unittest.main()
