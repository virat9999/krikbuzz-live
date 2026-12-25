(function () {
  var allowed = {
    "midnight-teal": "#080F1C",
    "arctic-blue": "#091221",
    "royal-amethyst": "#100D20",
    "solar-amber": "#18130E",
    "pearl-light": "#F1F5F9",
  };
  var id = "midnight-teal";
  try {
    var saved =
      localStorage.getItem("krik_theme") || localStorage.getItem("theme");
    if (saved === "light") id = "pearl-light";
    else if (saved && allowed[saved]) id = saved;
  } catch {
    /* ignore */
  }
  document.documentElement.setAttribute("data-theme", id);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", allowed[id]);
})();
