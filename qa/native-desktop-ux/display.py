"""Actual Windows monitor mode observation; no screenshot or viewport rescaling."""
import ctypes as C
from ctypes import wintypes as W
import json,sys,time
from PIL import ImageGrab
U=C.windll.user32
try: U.SetProcessDpiAwarenessContext(C.c_void_p(-4))
except Exception: pass
class DM(C.Structure):
 _fields_=[('device',W.WCHAR*32),('spec',W.WORD),('driver',W.WORD),('size',W.WORD),('extra',W.WORD),('fields',W.DWORD),('position_x',W.LONG),('position_y',W.LONG),('orientation',W.DWORD),('fixed',W.DWORD),('color',W.SHORT),('duplex',W.SHORT),('yres',W.SHORT),('tt',W.SHORT),('collate',W.SHORT),('form',W.WCHAR*32),('logpixels',W.WORD),('bits',W.DWORD),('width',W.DWORD),('height',W.DWORD),('flags',W.DWORD),('frequency',W.DWORD),('icm_method',W.DWORD),('icm_intent',W.DWORD),('media',W.DWORD),('dither',W.DWORD),('res1',W.DWORD),('res2',W.DWORD),('panwidth',W.DWORD),('panheight',W.DWORD)]
def mode(i):
 d=DM();d.size=C.sizeof(d)
 return d if U.EnumDisplaySettingsW(None,i,C.byref(d)) else None
def dimensions(d):return [d.width,d.height]
def observe():
 d=mode(-1); assert d
 a=W.RECT(); assert U.SystemParametersInfoW(48,0,C.byref(a),0)
 image=ImageGrab.grab(all_screens=True)
 return {'mode':dimensions(d),'primary':[U.GetSystemMetrics(0),U.GetSystemMetrics(1)],'capture_size':list(image.size),'workarea':[a.left,a.top,a.right,a.bottom],'monitor_count':U.GetSystemMetrics(80),'dpi_system':U.GetDpiForSystem(),'refresh':d.frequency}
def change(width,height):
 before=observe(); modes=[];i=0
 while i<4096:
  d=mode(i)
  if not d:break
  modes.append(d);i+=1
 pairs=sorted(set(tuple(dimensions(d)) for d in modes))
 selected=[d for d in modes if dimensions(d)==[width,height] and d.bits>=24]
 result={'requested':[width,height],'before':before,'supported_modes':[list(x) for x in pairs],'change_test':None,'change_result':None}
 if before['mode']!=[width,height] and selected:
  d=max(selected,key=lambda x:(x.bits,x.frequency)); d.fields=0x00080000|0x00100000|0x00040000
  result['change_test']=U.ChangeDisplaySettingsW(C.byref(d),2)
  if result['change_test']==0:result['change_result']=U.ChangeDisplaySettingsW(C.byref(d),0);time.sleep(3)
 observed=observe();result['observed']=observed
 result['target_confirmed']=observed['mode']==observed['primary']==observed['capture_size']==[width,height] and observed['monitor_count']==1
 return result
if __name__=='__main__':print(json.dumps(change(int(sys.argv[1]),int(sys.argv[2]))))
