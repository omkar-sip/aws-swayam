// Browser regression against dist/ using synthetic camera frames, never real hardware.
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'

const executable = process.env.CAMERA_TEST_BROWSER || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find(existsSync)
if (!executable) throw new Error('Set CAMERA_TEST_BROWSER to a Chromium browser executable.')
const root = path.resolve('dist')
const profile = await mkdtemp(path.join(tmpdir(), 'swayam-camera-check-'))
const server = createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  const file = path.resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`)
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return }
  try {
    const type = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json' }[path.extname(file)] || 'application/octet-stream'
    const contents = await readFile(file)
    res.writeHead(200, { 'Content-Type': type }).end(contents)
  } catch { res.writeHead(404).end() }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`
const browser = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let socket
let call
try {
  let port
  for (let i = 0; i < 100; i++) {
    try { port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break } catch { await delay(100) }
  }
  assert.ok(port, 'Browser started')
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  let id = 0
  const pending = new Map()
  const runtimeErrors = []
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.method === 'Runtime.exceptionThrown') runtimeErrors.push(message.params.exceptionDetails.text)
    if (!message.id) return
    const callback = pending.get(message.id)
    pending.delete(message.id)
    callback?.(message)
  }
  call = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id
    const timer = setTimeout(() => { pending.delete(requestId); reject(new Error(`CDP timeout: ${method}`)) }, 15000)
    pending.set(requestId, (message) => { clearTimeout(timer); message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result) })
    socket.send(JSON.stringify({ id: requestId, method, params }))
  })
  const evaluate = async (expression) => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  const waitFor = async (expression) => {
    for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await delay(100) }
    throw new Error(`Timed out: ${expression}`)
  }
  const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const cameraReady = "!!document.querySelector('.camera-shutter') && !document.querySelector('.camera-shutter').disabled"
  await call('Runtime.enable')
  await call('Page.enable')
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await call('Page.navigate', { url: origin })
  await waitFor("!!document.querySelector('.nav-button.prominent')")
  await click('.nav-button.prominent')
  await waitFor(cameraReady)
  assert.equal(await evaluate("document.querySelectorAll('.topbar, .bottom-nav, .demo-guide, .result-card').length"), 0)
  assert.equal(await evaluate("document.querySelectorAll('.camera-mode-strip button').length"), 3)
  assert.equal(await evaluate("document.querySelector('video').srcObject.getVideoTracks()[0].readyState"), 'live')
  console.log('PASS: Camera navigation opens the live view directly; dashboard and sample results are absent.')

  for (const title of ['Lab Report Summarizer', 'Label', 'Prescription']) {
    await click(`button[aria-label="${title}"]`)
    await waitFor(`document.querySelector('#camera-heading').textContent === ${JSON.stringify(title)}`)
  }
  for (const [width, height] of [[360, 780], [390, 844], [844, 390], [1280, 800]]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 1000 })
    assert.equal(await evaluate("[...document.querySelectorAll('.camera-toolbar button,.camera-controls button')].every(el => {const r=el.getBoundingClientRect();return r.left>=0 && r.top>=0 && r.right<=innerWidth && r.bottom<=innerHeight})"), true, `Controls fit ${width}x${height}`)
  }
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  const screenshot = await call('Page.captureScreenshot', { format: 'png' })
  const screenshotPath = path.join(tmpdir(), 'swayam-camera-preview.png')
  await writeFile(screenshotPath, Buffer.from(screenshot.data, 'base64'))
  console.log(`PASS: All three modes and mobile, landscape, desktop layouts. Screenshot: ${screenshotPath}`)

  await evaluate('window.oldTrack = document.querySelector("video").srcObject.getVideoTracks()[0]')
  await click('.camera-shutter')
  await waitFor("!!document.querySelector('.camera-stage img')?.naturalWidth")
  await waitFor("window.oldTrack.readyState === 'ended'")
  assert.equal(await evaluate("document.querySelector('.camera-review-actions a').download.endsWith('.jpg')"), true)
  await click('.camera-review-actions button')
  await waitFor(cameraReady)
  await evaluate('window.oldTrack = document.querySelector("video").srcObject.getVideoTracks()[0]')
  await click('.camera-side-action:last-child')
  await waitFor(cameraReady + " && window.oldTrack.readyState === 'ended'")
  assert.equal(await evaluate("document.querySelector('video').classList.contains('camera-mirrored')"), true)
  console.log('PASS: Capture produces an image and download; retake and flip reopen the camera and stop old tracks.')

  await evaluate(`(() => {
    const input = document.querySelector('input[aria-label="Upload from gallery"]');
    window.galleryOpened = false;
    input.addEventListener('click', event => { event.preventDefault(); window.galleryOpened = true }, {once:true});
    document.querySelector('.camera-side-action').click();
  })()`)
  assert.equal(await evaluate('window.galleryOpened'), true)
  const upload = `async () => {
    const canvas = document.createElement('canvas'); canvas.width = 120; canvas.height = 160;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = 'white'; ctx.fillRect(0,0,120,160);
    ctx.fillStyle = 'black'; ctx.fillText('Synthetic fixture', 8, 30);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const data = new DataTransfer(); data.items.add(new File([blob], 'synthetic-label.png', {type:'image/png'}));
    const input = document.querySelector('input[aria-label="Upload from gallery"]'); input.files = data.files;
    input.dispatchEvent(new Event('change', {bubbles:true}));
  }`
  await evaluate(`(${upload})()`)
  await waitFor("!!document.querySelector('.camera-stage img')?.naturalWidth")
  assert.equal(await evaluate("document.querySelector('.camera-review-actions a').download"), 'synthetic-label.png')
  await click('button[aria-label="Close camera"]')
  await waitFor("!!document.querySelector('.nav-button.prominent')")
  await evaluate("window.realGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied for regression', 'NotAllowedError') }")
  await click('.nav-button.prominent')
  await waitFor("!!document.querySelector('.camera-status[role=alert]')")
  assert.equal(await evaluate("document.querySelector('.camera-status').textContent.includes('Allow camera access')"), true)
  assert.equal(await evaluate("document.querySelector('.camera-shutter').disabled"), true)
  await evaluate(`(${upload})()`)
  await waitFor("!!document.querySelector('.camera-stage img')?.naturalWidth")
  console.log('PASS: Gallery opens independently and works even when camera permission is denied.')

  await click('button[aria-label="Close camera"]')
  await waitFor("!!document.querySelector('.nav-button.prominent')")
  await evaluate("(async () => { window.lateStream = await window.realGetUserMedia({video:true}); navigator.mediaDevices.getUserMedia = () => new Promise(resolve => { window.resolveCamera = resolve }) })()")
  await click('.nav-button.prominent')
  await waitFor("typeof window.resolveCamera === 'function'")
  await click('button[aria-label="Close camera"]')
  await waitFor("!!document.querySelector('.nav-button.prominent')")
  await evaluate('window.resolveCamera(window.lateStream)')
  await waitFor("window.lateStream.getTracks().every(track => track.readyState === 'ended')")
  assert.equal(await evaluate('document.body.style.overflow'), '')
  assert.deepEqual(runtimeErrors, [])
  console.log('PASS: Closing during a pending camera request releases late streams; no browser runtime exceptions.')
} finally {
  if (call) await call('Browser.close').catch(() => {})
  socket?.close()
  browser.kill()
  server.close()
  await delay(800)
  if (path.dirname(path.resolve(profile)) === path.resolve(tmpdir()) && path.basename(profile).startsWith('swayam-camera-check-')) {
    await rm(profile, {recursive:true, force:true, maxRetries:3}).catch(() => {})
  }
}
