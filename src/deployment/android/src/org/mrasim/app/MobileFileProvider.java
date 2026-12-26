package org.mrasim.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.util.UUID;

/** One bounded private picker copy, no public directory, no persistence of URI
 * permission. Provider is non-exported; the opaque token is returned only to
 * the WebView file input. No write or directory enumeration API.
 */
public final class MobileFileProvider extends ContentProvider {
    private static final String DIR="mrasim-mobile-picker-v1";
    private static Entry live;
    private static final class Entry {
        final String token,name,mime,authority; final File file;
        Entry(String token,String name,String mime,String authority,File file){this.token=token;this.name=name;this.mime=mime;this.authority=authority;this.file=file;}
    }
    @Override public boolean onCreate(){return true;}
    static synchronized File newPrivateCopy(Context context) throws java.io.IOException {
        File dir=new File(context.getCacheDir(),DIR);
        if(!dir.isDirectory()&&!dir.mkdir())throw new java.io.IOException("picker cache unavailable");
        return File.createTempFile("selection-",".tmp",dir);
    }
    static synchronized Uri publish(Context context,File file,String name,String mime){
        clearLive();
        String authority=context.getPackageName()+".mobilefiles";
        live=new Entry(UUID.randomUUID().toString().replace("-",""),name,mime,authority,file);
        return new Uri.Builder().scheme("content").authority(authority).appendPath(live.token).build();
    }
    private static void clearLive(){if(live!=null){live.file.delete();live=null;}}
    static synchronized void clear(Context context){clearLive();}
    static synchronized void purgeStale(Context context){
        clearLive();
        File dir=new File(context.getCacheDir(),DIR);File[] files=dir.listFiles();
        if(files!=null)for(File f:files)if(f.isFile()&&f.getName().matches("selection-[a-zA-Z0-9_-]+\\.tmp"))f.delete();
    }
    private static synchronized Entry exact(Uri uri){
        if(live==null||uri==null||!"content".equals(uri.getScheme())||!live.authority.equals(uri.getAuthority())||
            uri.getQuery()!=null||uri.getFragment()!=null||uri.getPathSegments().size()!=1||
            !live.token.equals(uri.getPathSegments().get(0))||!live.file.isFile())return null;
        return live;
    }
    @Override public String getType(Uri uri){Entry e=exact(uri);return e==null?null:e.mime;}
    @Override public Cursor query(Uri uri,String[] projection,String selection,String[] args,String order){
        Entry e=exact(uri);if(e==null||selection!=null||args!=null||order!=null)return null;
        String[] columns=projection==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:projection;
        Object[] values=new Object[columns.length];
        for(int i=0;i<columns.length;i++){
            if(OpenableColumns.DISPLAY_NAME.equals(columns[i]))values[i]=e.name;
            else if(OpenableColumns.SIZE.equals(columns[i]))values[i]=e.file.length();
            else values[i]=null;
        }
        MatrixCursor cursor=new MatrixCursor(columns,1);cursor.addRow(values);return cursor;
    }
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException {
        Entry e=exact(uri);if(e==null||!"r".equals(mode))throw new FileNotFoundException("picker selection unavailable");
        return ParcelFileDescriptor.open(e.file,ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
    @Override public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
    @Override public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
}
