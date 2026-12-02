(function () {
  var saved = null;
  try {
    saved = localStorage.getItem("pacebuddy-theme");
  } catch {
    // Storage may be unavailable in restricted/iframe contexts
  }
  var dark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
})();
