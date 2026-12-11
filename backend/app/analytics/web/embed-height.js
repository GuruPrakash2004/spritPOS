/* Inside the host app's frame (?embed=1): tell the host how tall this page is, so the frame grows to the full page and only the host's own
   scroll bar is used. Same address as the host (the module is served at /analytics there), so the message goes to our own origin only. */
(function () {
  if (document.documentElement.dataset.embed !== "1" || window.parent === window) return;
  var last = 0;
  function send() {
    var h = Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (h && h !== last) { last = h; window.parent.postMessage({ type: "md-height", height: h }, window.location.origin); }
  }
  new ResizeObserver(send).observe(document.documentElement);
  window.addEventListener("load", send);
  send();
})();
