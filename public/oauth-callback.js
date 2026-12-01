(function () {
  var type = document.body && document.body.getAttribute("data-oauth-type");
  if (window.opener && type) {
    window.opener.postMessage({ type: type }, window.location.origin);
    window.close();
  } else {
    window.location.href = "/";
  }
})();
