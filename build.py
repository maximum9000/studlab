"""Build index.html from src/: puts the stylesheet and every script inside one file.  Run: python build.py"""
import json, os, re
ROOT = os.path.dirname(os.path.abspath(__file__)); SRC = os.path.join(ROOT, 'src')
read = lambda *p: open(os.path.join(*p), encoding='utf-8').read()
def write(text, *p):
    with open(os.path.join(*p), 'w', encoding='utf-8', newline='\n') as f: f.write(text)

# The Connect page offers the relay code, so keep that copy in step with relay/worker.js.
write('/* Generated from relay/worker.js by build.py */\nwindow.RELAY_SRC = ' + json.dumps(read(ROOT, 'relay', 'worker.js')).replace('</', '<\\/') + ';\n', SRC, 'js', 'relaysrc.js')
html = read(SRC, 'index.html').replace('<link rel="stylesheet" href="css/studlab.css">', '<style>\n' + read(SRC, 'css', 'studlab.css') + '\n</style>')
html = re.sub(r'<script src="([^"]+)"></script>', lambda m: '<script>\n' + read(SRC, m.group(1)).replace('</script', '<\\/script') + '\n</script>', html)
write(html, ROOT, 'index.html')
print('built index.html,', len(html.encode()), 'bytes')
