export function setupTimings($,samples,measuring,setExpiry) {
  $("timings").insertAdjacentHTML("beforeend",`
    <p>Measure on this device for 30 minutes. Reopen Sprig to measure startup, then use it normally. Nothing is sent.</p>
    <p id="timing-values"></p>
    <button type="button" class="text-button" id="timing-toggle">Start measuring</button>`);
  function show() {
    $("timing-toggle").textContent = measuring() ? "Stop measuring" : "Start measuring";
    $("timing-values").textContent = measuring()
      ? ["Latest times to next frame",...[...samples].map(([label,value]) => `${label}: ${value}`)].join("\n") : "";
  }
  let movingUntil = 0;
  function sampleMotion() {
    if (!measuring()) return;
    if (!movingUntil) {
      let start,frames = 0;
      requestAnimationFrame(function frame(time) {
        if (time > movingUntil || !measuring() || document.hidden) { movingUntil = 0; return; }
        start ??= time;
        if (time-start >= 250) samples.set("Scrolling / drag",`${Math.round(1000*frames/(time-start))} fps`);
        frames++;
        requestAnimationFrame(frame);
      });
    }
    movingUntil = performance.now()+80;
  }
  function listen() {
    if (measuring()) document.addEventListener("scroll",sampleMotion,{capture:true,passive:true});
    else document.removeEventListener("scroll",sampleMotion,true);
  }
  $("timing-toggle").onclick = () => {
    const until = measuring() ? 0 : Date.now()+1800000;
    setExpiry(until);
    samples.clear();
    try { localStorage.setItem("sprig-measure-until",String(until)); } catch {}
    listen();
    show();
  };
  listen();
  return {show,sampleMotion};
}
