(function () {
  "use strict";

  var prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------------------------------------------------
     Sticky header shrink-on-scroll
  --------------------------------------------------------- */
  var header = document.querySelector(".site-header");
  if (header) {
    var onScroll = function () {
      header.classList.toggle("is-scrolled", window.scrollY > 12);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  /* ---------------------------------------------------------
     Intro splash: diagonal wipe-in reveals the logo, then the logo
     dissolves away while the splash fades out, dissolving the real
     page in beneath it.
     One continuous load animation, no scroll interaction needed.
     Plays once per visit (see the script in index.html).
  --------------------------------------------------------- */
  var intro = document.getElementById("intro");
  if (intro) {
    if (prefersReducedMotion || document.documentElement.classList.contains("intro-seen")) {
      intro.remove();
    } else {
      var introTotalDuration = 3400;
      var introTimer;
      var finishIntro = function () {
        window.clearTimeout(introTimer);
        document.body.style.overflow = "";
        document.removeEventListener("keydown", onIntroKeydown);
        intro.remove();
      };
      var onIntroKeydown = function (e) {
        if (e.key === "Escape") { finishIntro(); }
      };
      document.body.style.overflow = "hidden";
      introTimer = window.setTimeout(finishIntro, introTotalDuration);
      intro.addEventListener("click", finishIntro);
      document.addEventListener("keydown", onIntroKeydown);
    }
  }

  /* ---------------------------------------------------------
     Mobile menu toggle
  --------------------------------------------------------- */
  var navToggle = document.querySelector(".nav__toggle");
  var mobileMenu = document.querySelector(".mobile-menu");
  if (navToggle && mobileMenu) {
    var positionMenu = function () {
      if (header) { mobileMenu.style.top = header.getBoundingClientRect().bottom + "px"; }
    };
    var closeMenu = function () {
      navToggle.setAttribute("aria-expanded", "false");
      mobileMenu.classList.remove("is-open");
      document.body.style.overflow = "";
    };
    var openMenu = function () {
      positionMenu();
      navToggle.setAttribute("aria-expanded", "true");
      mobileMenu.classList.add("is-open");
      document.body.style.overflow = "hidden";
    };
    window.addEventListener("resize", positionMenu);
    navToggle.addEventListener("click", function () {
      var expanded = navToggle.getAttribute("aria-expanded") === "true";
      if (expanded) { closeMenu(); } else { openMenu(); }
    });
    mobileMenu.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", closeMenu);
    });
    window.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { closeMenu(); }
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth >= 1024) { closeMenu(); }
    });
  }

  /* ---------------------------------------------------------
     Scroll-reveal animations (IntersectionObserver)
  --------------------------------------------------------- */
  var revealTargets = document.querySelectorAll("[data-reveal], [data-reveal-group]");
  if (revealTargets.length) {
    if (prefersReducedMotion || !("IntersectionObserver" in window)) {
      revealTargets.forEach(function (el) { el.classList.add("is-visible"); });
    } else {
      var io = new IntersectionObserver(
        function (entries, observer) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.15, rootMargin: "0px 0px -60px 0px" }
      );
      revealTargets.forEach(function (el) { io.observe(el); });
    }
  }

  /* ---------------------------------------------------------
     Animated stat counters
  --------------------------------------------------------- */
  var counters = document.querySelectorAll("[data-counter]");
  if (counters.length) {
    var animateCounter = function (el) {
      var target = parseFloat(el.getAttribute("data-counter"));
      var suffix = el.getAttribute("data-counter-suffix") || "";
      var duration = 1400;
      var start = null;

      if (prefersReducedMotion) {
        el.textContent = target + suffix;
        return;
      }

      var step = function (timestamp) {
        if (start === null) start = timestamp;
        var progress = Math.min((timestamp - start) / duration, 1);
        var eased = 1 - Math.pow(1 - progress, 3);
        var value = Math.floor(eased * target);
        el.textContent = value + suffix;
        if (progress < 1) {
          window.requestAnimationFrame(step);
        } else {
          el.textContent = target + suffix;
        }
      };
      window.requestAnimationFrame(step);
    };

    if (!("IntersectionObserver" in window)) {
      counters.forEach(animateCounter);
    } else {
      var counterIo = new IntersectionObserver(
        function (entries, observer) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              animateCounter(entry.target);
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.5 }
      );
      counters.forEach(function (el) { counterIo.observe(el); });
    }
  }

  /* ---------------------------------------------------------
     Contact / quote form validation + submit handling
     NOTE: This is a static site with no backend. The form is
     wired to Formspree (https://formspree.io) — replace
     YOUR_FORM_ID in contact.html with a real endpoint to
     receive submissions by email. See README.md.
  --------------------------------------------------------- */
  var quoteForm = document.querySelector("[data-quote-form]");
  if (quoteForm) {
    var statusBox = quoteForm.querySelector("[data-form-status]");

    var showStatus = function (type, message) {
      if (!statusBox) return;
      statusBox.className = "form-status is-visible form-status--" + type;
      statusBox.innerHTML = "<span>" + message + "</span>";
      statusBox.setAttribute("role", "alert");
      statusBox.scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "center" });
    };

    var validators = {
      name: function (v) { return v.trim().length >= 2 || "Please enter your full name."; },
      phone: function (v) { return /^[0-9+()\-\s]{7,}$/.test(v.trim()) || "Please enter a valid phone number."; },
      email: function (v) { return v.trim() === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) || "Please enter a valid email address."; },
      service: function (v) { return v !== "" || "Please select a service type."; },
      message: function (v) { return v.trim().length >= 10 || "Please add a few details (10+ characters) so we can help."; }
    };

    var validateField = function (field) {
      var name = field.name;
      var validator = validators[name];
      if (!validator) return true;
      var result = validator(field.value);
      var wrapper = field.closest(".field");
      if (result === true) {
        wrapper.classList.remove("has-error");
        return true;
      } else {
        wrapper.classList.add("has-error");
        var errorEl = wrapper.querySelector(".field__error");
        if (errorEl) errorEl.textContent = result;
        return false;
      }
    };

    quoteForm.querySelectorAll("input, select, textarea").forEach(function (field) {
      field.addEventListener("blur", function () { validateField(field); });
    });

    quoteForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var fields = quoteForm.querySelectorAll("input[name], select[name], textarea[name]");
      var allValid = true;
      fields.forEach(function (field) {
        if (!validateField(field)) allValid = false;
      });

      if (!allValid) {
        showStatus("error", "Please fix the highlighted fields below and try again.");
        return;
      }

      var submitBtn = quoteForm.querySelector("[type='submit']");
      var originalText = submitBtn ? submitBtn.textContent : "";
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Sending...";
      }

      var endpoint = quoteForm.getAttribute("action") || "";
      var isConfigured = endpoint.indexOf("YOUR_FORM_ID") === -1 && endpoint !== "";

      if (!isConfigured) {
        window.setTimeout(function () {
          if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = originalText; }
          showStatus(
            "success",
            "Thanks! This form isn't connected to an email inbox yet — see README.md to finish setup in under 5 minutes. In the meantime, please call <strong>(604) 792-3774</strong>."
          );
          quoteForm.reset();
        }, 600);
        return;
      }

      fetch(endpoint, {
        method: "POST",
        headers: { Accept: "application/json" },
        body: new FormData(quoteForm)
      })
        .then(function (response) {
          if (response.ok) {
            showStatus("success", "Thanks! Your request has been sent. We'll get back to you shortly.");
            quoteForm.reset();
          } else {
            showStatus("error", "Something went wrong sending your request. Please call (604) 792-3774 instead.");
          }
        })
        .catch(function () {
          showStatus("error", "Something went wrong sending your request. Please call (604) 792-3774 instead.");
        })
        .finally(function () {
          if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = originalText; }
        });
    });
  }

  /* ---------------------------------------------------------
     Current year in footer
  --------------------------------------------------------- */
  document.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });
})();
