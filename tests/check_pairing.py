"""Exercise the HTTPS backup with both MQTT endpoints offline and no external traffic."""
import os, json, http.server, threading, queue, base64
from pathlib import Path
from playwright.sync_api import sync_playwright

os.chdir(Path(__file__).resolve().parents[1])
peers, packets, errors = {}, [], []

class Site(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.path.endswith('/sse'):
            stream = queue.Queue()
            peers.setdefault(self.path[:-4], []).append(stream)
            self.send_response(200)
            self.send_header('Content-Type','text/event-stream')
            self.end_headers()
            self.wfile.write(b'event: open\ndata: {}\n\n')
            try:
                while True:
                    self.wfile.write(stream.get(timeout=60))
                    self.wfile.flush()
            except (ConnectionError,queue.Empty):
                pass
            return
        super().do_GET()
    def do_POST(self):
        data=self.rfile.read(int(self.headers['Content-Length'])).decode()
        if len(self.path)>65 or len(data)>4096 or self.headers.get('X-Firebase')!='no' or self.headers.get('X-Cache')!='no':
            errors.append('invalid relay request')
        base64.b64decode(data,validate=True)
        packets.append(data)
        payload=('data: '+json.dumps(dict(event='message',message=data))+'\n\n').encode()
        for q in peers.get(self.path,[]):q.put(payload)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'{}')

def run(pw,url):
    b=pw.chromium.launch(executable_path=os.environ.get('CHROME'))
    def load():
        p=b.new_page(viewport={'width':360,'height':700},is_mobile=True,has_touch=True,service_workers='block')
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('dialog',lambda d:d.accept())
        js=Path('reading.js').read_text()
        js=js.replace("['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt']", "[]").replace('https://ntfy.sh',url)
        assert 'wss://' not in js
        p.route('**/reading.js',lambda r:r.fulfill(content_type='application/javascript',body=js))
        p.set_default_timeout(18000)
        return p
    def click(p,k):
        p.locator('#reading [data-do='+k+']').first.click()
    c=load()
    p=load()
    c.goto(url+'/join.html')
    click(c,'child')
    c.evaluate("modal.input=String(modal.ans);answerAdult()")
    code=c.locator('#reading .code').inner_text().replace(' ','')
    c.screenshot(path='/tmp/reader-code.png')
    p.add_init_script("Date.now=(()=>{const f=Date.now;return ()=>f()+300000})()")
    p.goto(url+'/join.html#'+code)
    click(p,'manual')
    c.wait_for_selector('[data-do=approve]')
    assert p.locator('#reading .code').inner_text() in c.locator('[data-do=approve]').inner_text()
    assert not c.evaluate("localStorage.getItem('alif.reader.khalid')")
    click(c,'approve')
    p.wait_for_selector('[data-do=start]')
    print('PASS backup pairing when both MQTT paths are unavailable, QR link and clock skew')
    click(p,'start')
    p.wait_for_selector('[data-do=ok]')
    click(p,'again')
    p.wait_for_selector('[data-do=ok]:enabled')
    assert c.evaluate('state.reading.round')==0
    click(p,'ok')
    p.wait_for_selector('[data-do=ok]:enabled')
    assert c.evaluate('state.reading.round')==1
    old=c.evaluate('state.reading.current')
    p.reload()
    click(p,'parent')
    p.wait_for_selector('[data-do=ok]:enabled')
    assert c.evaluate('state.reading.current')==old
    click(p,'miss')
    p.wait_for_selector('[data-do=ok]:enabled')
    assert c.evaluate('state.reading.round')==2
    print('PASS encrypted backup reading, unscored repeat, saved reconnect, correct and missed marks')
    click(p,'home')
    p.goto(url+'/join.html?baba')
    p.wait_for_selector('#code')
    assert p.locator('[data-do=saved]').is_visible()
    assert not errors, errors
    print('PASS fresh-code override, no console errors,',len(packets),'encrypted packets')
    b.close()

if __name__=='__main__':
    http=http.server.ThreadingHTTPServer(('127.0.0.1',0),Site)
    threading.Thread(target=http.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:run(pw,'http://127.0.0.1:%s'%http.server_port)
    finally:
        http.shutdown()
