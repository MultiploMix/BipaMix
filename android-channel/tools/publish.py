"""Gera o canal Android usando um APK já compilado e os assets Android correspondentes."""
import argparse, hashlib, json, shutil, subprocess
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

p=argparse.ArgumentParser()
p.add_argument('--assets',required=True,type=Path)
p.add_argument('--apk',required=True,type=Path)
p.add_argument('--web-version',required=True,type=int)
p.add_argument('--native-version',required=True,type=int)
p.add_argument('--channel',required=True,type=Path)
p.add_argument('--keystore',required=True,type=Path)
p.add_argument('--java',required=True)
args=p.parse_args()
names={'index.html','android-scanner.js','android-layout.css','catalogo-piloto.json',
       'catalog-cloud.js','color-cloud.js','firebase-config.js','firebase-sdk.js'}
args.channel.mkdir(parents=True,exist_ok=True)
web=args.channel/f'web-{args.web_version}.zip'
apk=args.channel/f'BipaMix-{args.native_version}.apk'
with ZipFile(web,'w',ZIP_DEFLATED) as z:
    for name in sorted(names):
        z.write(args.assets/name,name)
with ZipFile(web) as z:
    assert z.testzip() is None and set(z.namelist())==names
shutil.copyfile(args.apk,apk)
def sha(file):return hashlib.sha256(file.read_bytes()).hexdigest()
data=dict(schema=1,webVersion=args.web_version,nativeVersion=args.native_version,
          webFile=web.name,webSha256=sha(web),apkFile=apk.name,apkSha256=sha(apk))
import tempfile
with tempfile.TemporaryDirectory() as d:
    payload=Path(d)/'payload.json'
    payload.write_text(json.dumps(data,separators=(',',':')),encoding='utf8')
    subprocess.run([args.java,str(Path(__file__).with_name('SignChannel.java')),str(args.keystore),str(payload),str(args.channel/'manifest.json')],check=True)
print(json.dumps(data))

