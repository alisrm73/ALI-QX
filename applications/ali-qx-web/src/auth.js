import {
  acceptInvite, getIdentityConfig, getUser, handleAuthCallback, login, logout,
  onAuthChange, requestPasswordRecovery, signup, updateUser
} from "./auth-provider.js";

const copy = {
  ar: {
    login:"تسجيل الدخول", signup:"إنشاء حساب", recovery:"استعادة كلمة المرور",
    reset:"تعيين كلمة مرور جديدة", account:"إعدادات الحساب", unavailable:"خدمة الحساب غير مفعّلة. يجب تفعيل Netlify Identity للمشروع أولاً.",
    email:"البريد الإلكتروني", password:"كلمة المرور", confirm:"تأكيد كلمة المرور",
    newEmail:"البريد الجديد", newPassword:"كلمة المرور الجديدة", currentEmail:"البريد الحالي",
    submitLogin:"دخول", submitSignup:"إنشاء الحساب", sendRecovery:"إرسال رابط الاستعادة",
    save:"حفظ التغييرات", signout:"تسجيل الخروج", back:"العودة لتسجيل الدخول",
    create:"إنشاء حساب جديد", forgot:"نسيت كلمة المرور؟", close:"إغلاق",
    rule:"كلمة المرور يجب أن تتضمن 8 محارف Unicode غير بيضاء على الأقل.",
    mismatch:"تأكيد كلمة المرور غير مطابق.", noChanges:"أدخل بريداً جديداً أو كلمة مرور جديدة.",
    loginSuccess:"تم تسجيل الدخول.", signupSent:"تم إرسال طلب إنشاء الحساب. تحقق من بريدك لتأكيده قبل تسجيل الدخول.",
    recoverySent:"إذا كان البريد مسجلاً، ستصلك رسالة استعادة.",
    emailPending:"تم طلب تغيير البريد. أكّد العنوان الجديد من الرسالة.",
    emailChanged:"تم تأكيد تغيير البريد الإلكتروني بنجاح.",
    emailAndPasswordPending:"تم تحديث كلمة المرور وطلب تغيير البريد. أكّد البريد الجديد من الرسالة.",
    passwordSavedEmailFailed:"تم تحديث كلمة المرور، لكن تعذّر تغيير البريد. يمكنك إعادة المحاولة.",
    refreshFailed:"تم تنفيذ طلب التحديث، لكن تعذّر تحديث حالة الحساب. أعد فتح النافذة للتحقق.",
    saved:"تم تحديث بيانات الحساب.", passwordSaved:"تم تحديث كلمة المرور.",
    failed:"تعذّر إكمال العملية. تحقق من البيانات وحالة خدمة الحساب ثم حاول مجدداً.",
    recoveryPrompt:"أدخل كلمة مرور جديدة لإكمال استعادة الحساب.",
    invite:"قبول الدعوة", invitePrompt:"أنشئ كلمة مرور لإكمال إنشاء حسابك."
  },
  en: {
    login:"Sign in", signup:"Create account", recovery:"Password recovery",
    reset:"Set a new password", account:"Account settings", unavailable:"Account service is not enabled. Enable Netlify Identity for this project first.",
    email:"Email address", password:"Password", confirm:"Confirm password",
    newEmail:"New email", newPassword:"New password", currentEmail:"Current email",
    submitLogin:"Sign in", submitSignup:"Create account", sendRecovery:"Send recovery link",
    save:"Save changes", signout:"Sign out", back:"Back to sign in",
    create:"Create a new account", forgot:"Forgot password?", close:"Close",
    rule:"Password must contain at least 8 non-whitespace Unicode characters.",
    mismatch:"Password confirmation does not match.", noChanges:"Enter a new email or password.",
    loginSuccess:"You are signed in.", signupSent:"Signup request sent. Check your email to confirm the account before signing in.",
    recoverySent:"If the email is registered, a recovery message will be sent.",
    emailPending:"Email change requested. Confirm the new address from the email message.",
    emailChanged:"Email address changed successfully.",
    emailAndPasswordPending:"Password updated and email change requested. Confirm the new address from your email.",
    passwordSavedEmailFailed:"Password was updated, but the email change failed. You can retry it.",
    refreshFailed:"The update request was processed, but the account state could not be refreshed. Reopen the dialog to verify.",
    saved:"Account details updated.", passwordSaved:"Password updated.",
    failed:"The operation could not be completed. Check the details and account service, then try again.",
    recoveryPrompt:"Enter a new password to finish recovering your account.",
    invite:"Accept invitation", invitePrompt:"Create a password to finish setting up your account."
  }
};
const lang = () => document.documentElement.lang === "en" ? "en" : "ar";
const tr = (key) => copy[lang()][key] || key;
const el = (tag, cls, value) => {
  const item = document.createElement(tag);
  if (cls) item.className = cls;
  if (value !== undefined) item.textContent = value;
  return item;
};
const validPassword = (value) => Array.from(value).filter((character) => !/\s/u.test(character)).length >= 8;
const reportAuthError = (operation, error) => {
  const details = {
    operation,
    name: typeof error?.name === "string" ? error.name : "UnknownError",
    status: Number.isInteger(error?.status) ? error.status : undefined,
    code: typeof error?.code === "string" && /^[A-Z0-9_]{1,64}$/.test(error.code)
      ? error.code
      : undefined
  };
  console.error("[ALI-QX auth]", details);
};

export function initializeAccountUI(profileButton) {
  if (!profileButton) return;
  let user = null;
  let pendingInviteToken = null;
  let enabled = Boolean(getIdentityConfig());
  const isLoginPage = () => window.location.pathname === "/login.html";

  const dialog = el("dialog", "account-dialog");
  const shell = el("div", "account-dialog-shell");
  const header = el("header", "account-dialog-header");
  const title = el("h2", "", "");
  title.id = "accountDialogTitle";
  const close = el("button", "account-dialog-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", tr("close"));
  close.addEventListener("click", () => dialog.close());
  header.append(title, close);
  const content = el("div", "account-dialog-body");
  const status = el("p", "account-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  shell.append(header, content, status);
  dialog.append(shell);
  dialog.setAttribute("aria-labelledby", "accountDialogTitle");
  document.body.append(dialog);

  const setStatus = (message, kind = "") => {
    status.textContent = message;
    status.className = "account-status" + (kind ? " is-" + kind : "");
  };
  const setUser = (value) => {
    user = value || null;
    const label = profileButton.querySelector("[data-i18n]");
    if (label) label.textContent = user?.email || (lang() === "en" ? "My account" : "حسابي");
    profileButton.setAttribute("aria-label", user?.email || tr("account"));
  };
  const refreshUser = async () => {
    try {
      setUser(await getUser());
      return true;
    } catch {
      return false;
    }
  };
  const field = (labelText, type, name, options = {}) => {
    const wrap = el("label", "account-field");
    wrap.append(el("span", "", labelText));
    const input = el("input", "account-input");
    input.type = type;
    input.name = name;
    input.required = Boolean(options.required);
    input.autocomplete = options.autocomplete || "off";
    if (options.value) input.value = options.value;
    if (options.readOnly) input.readOnly = true;
    if (options.minLength) input.minLength = options.minLength;
    wrap.append(input);
    return { wrap, input };
  };
  const button = (label, cls = "button button-primary", type = "submit") => {
    const item = el("button", cls, label);
    item.type = type;
    return item;
  };

  function render(mode) {
    content.replaceChildren();
    setStatus("");
    title.textContent = tr(mode);
    if (!enabled) {
      content.append(el("p", "account-unavailable", tr("unavailable")));
      return;
    }

    const form = el("form", "account-form");
    if (mode === "account") {
      const current = field(tr("currentEmail"), "email", "currentEmail", { value:user?.email || "", readOnly:true });
      const email = field(tr("newEmail"), "email", "newEmail", { autocomplete:"email" });
      const password = field(tr("newPassword"), "password", "newPassword", { autocomplete:"new-password" });
      form.append(current.wrap, email.wrap, password.wrap, button(tr("save")));
      const signout = button(tr("signout"), "button button-secondary", "button");
      signout.addEventListener("click", async () => {
        signout.disabled = true;
        try {
          await logout();
          setUser(null);
          if (!isLoginPage()) window.location.replace("/login.html");
          else dialog.close();
        } catch {
          setStatus(tr("failed"), "error");
          signout.disabled = false;
        }
      });
      form.append(signout);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const newEmail = email.input.value.trim();
        const newPassword = password.input.value;
        if (!newEmail && !newPassword) return setStatus(tr("noChanges"), "error");
        if (newPassword && !validPassword(newPassword)) return setStatus(tr("rule"), "error");
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        let passwordUpdated = false;
        try {
          if (newPassword) {
            await updateUser({ password:newPassword });
            passwordUpdated = true;
          }
          const changingEmail = Boolean(newEmail && newEmail !== user?.email);
          if (changingEmail) {
            await updateUser({ email:newEmail });
          }
          password.input.value = "";
          email.input.value = "";
          const refreshed = await refreshUser();
          if (!refreshed) {
            setStatus(tr("refreshFailed"), "error");
            return;
          }

          if (changingEmail && passwordUpdated) {
            setStatus(tr("emailAndPasswordPending"), "success");
          } else if (changingEmail) {
            setStatus(tr("emailPending"), "success");
          } else {
            setStatus(passwordUpdated ? tr("passwordSaved") : tr("saved"), "success");
          }
        } catch {
          setStatus(
            passwordUpdated ? tr("passwordSavedEmailFailed") : tr("failed"),
            "error"
          );
        } finally { submit.disabled = false; }
      });
      content.append(form);
      return;
    }

    if (mode === "invite") {
      form.append(el("p", "account-help", tr("invitePrompt")));
      const password = field(tr("newPassword"), "password", "password", {
        required:true, autocomplete:"new-password", minLength:8
      });
      const confirm = field(tr("confirm"), "password", "confirm", {
        required:true, autocomplete:"new-password", minLength:8
      });
      form.append(password.wrap, confirm.wrap, button(tr("invite")));
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!pendingInviteToken) {
          setStatus(tr("failed"), "error");
          return;
        }
        if (!validPassword(password.input.value)) return setStatus(tr("rule"), "error");
        if (password.input.value !== confirm.input.value) return setStatus(tr("mismatch"), "error");
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        try {
          const acceptedUser = await acceptInvite(pendingInviteToken, password.input.value);
          pendingInviteToken = null;
          setUser(acceptedUser);
          if (isLoginPage()) {
            window.location.replace("/");
            return;
          }
          render("account");
          setStatus(tr("loginSuccess"), "success");
        } catch (error) {
          reportAuthError("accept_invite", error);
          setStatus(tr("failed"), "error");
          submit.disabled = false;
        }
      });
      content.append(form);
      return;
    }

    if (mode === "reset") {
      form.append(el("p", "account-help", tr("recoveryPrompt")));
      const password = field(tr("newPassword"), "password", "password", { required:true, autocomplete:"new-password", minLength:8 });
      const confirm = field(tr("confirm"), "password", "confirm", { required:true, autocomplete:"new-password", minLength:8 });
      form.append(password.wrap, confirm.wrap, button(tr("reset")));
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!validPassword(password.input.value)) return setStatus(tr("rule"), "error");
        if (password.input.value !== confirm.input.value) return setStatus(tr("mismatch"), "error");
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        try {
          await updateUser({ password:password.input.value });
          const refreshed = await refreshUser();
          if (!refreshed) {
            setStatus(tr("refreshFailed"), "error");
            submit.disabled = false;
            return;
          }
          setStatus(tr("passwordSaved"), "success");
          window.setTimeout(() => dialog.close(), 800);
        } catch { setStatus(tr("failed"), "error"); submit.disabled = false; }
      });
      content.append(form);
      return;
    }

    const email = field(tr("email"), "email", "email", { required:true, autocomplete:"email" });
    form.append(email.wrap);
    if (mode === "recovery") {
      form.append(button(tr("sendRecovery")));
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        try { await requestPasswordRecovery(email.input.value.trim()); setStatus(tr("recoverySent"), "success"); }
        catch { setStatus(tr("failed"), "error"); }
        finally { submit.disabled = false; }
      });
    } else {
      const password = field(tr("password"), "password", "password", {
        required:true, autocomplete:mode === "signup" ? "new-password" : "current-password",
        minLength:mode === "signup" ? 8 : undefined
      });
      form.append(password.wrap);
      if (mode === "signup") {
        const confirm = field(tr("confirm"), "password", "confirm", { required:true, autocomplete:"new-password", minLength:8 });
        form.append(confirm.wrap, button(tr("submitSignup")));
        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          if (!validPassword(password.input.value)) return setStatus(tr("rule"), "error");
          if (password.input.value !== confirm.input.value) return setStatus(tr("mismatch"), "error");
          const submit = form.querySelector('button[type="submit"]');
          submit.disabled = true;
          try {
            await signup(email.input.value.trim(), password.input.value);
            let authenticatedUser = null;
            try {
              authenticatedUser = await getUser();
            } catch {
              setUser(null);
              setStatus(tr("refreshFailed"), "error");
              return;
            }

            if (authenticatedUser) {
              setUser(authenticatedUser);
              if (isLoginPage()) {
                window.location.replace("/");
                return;
              }
              render("account");
              setStatus(tr("loginSuccess"), "success");
            } else {
              setUser(null);
              setStatus(tr("signupSent"), "success");
            }
          } catch (error) {
            reportAuthError("signup", error);
            setStatus(tr("failed"), "error");
          }
          finally { submit.disabled = false; }
        });
      } else {
        form.append(button(tr("submitLogin")));
        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          const submit = form.querySelector('button[type="submit"]');
          submit.disabled = true;
          try {
            const authenticatedUser = await login(email.input.value.trim(), password.input.value);
            setUser(authenticatedUser);
            if (isLoginPage()) {
              window.location.replace("/");
              return;
            }
            setStatus(tr("loginSuccess"), "success");
            window.setTimeout(() => dialog.close(), 500);
          } catch (error) {
            reportAuthError("login", error);
            setStatus(tr("failed"), "error");
            submit.disabled = false;
          }
        });
      }
    }

    const links = el("div", "account-links");
    if (mode === "login") {
      const create = button(tr("create"), "account-link", "button");
      create.addEventListener("click", () => render("signup"));
      const forgot = button(tr("forgot"), "account-link", "button");
      forgot.addEventListener("click", () => render("recovery"));
      links.append(create, forgot);
    } else {
      const back = button(tr("back"), "account-link", "button");
      back.addEventListener("click", () => render("login"));
      links.append(back);
    }
    form.append(links);
    content.append(form);
  }

  profileButton.addEventListener("click", async () => {
    enabled = Boolean(getIdentityConfig());
    if (enabled) {
      try {
        setUser(await getUser());
        if (user && isLoginPage()) {
          window.location.replace("/");
          return;
        }
        render(user ? "account" : "login");
      } catch {
        setUser(null);
        render("login");
        setStatus(tr("failed"), "error");
      }
    } else {
      render("login");
    }
    dialog.showModal();
  });

  if (enabled) {
    onAuthChange((event, value) => {
      setUser(event === "logout" ? null : value);
      if (event === "logout" && !isLoginPage()) {
        window.location.replace("/login.html");
      }
    });
    getUser().then((value) => {
      setUser(value);
      if (value && isLoginPage()) window.location.replace("/");
    }).catch(() => setUser(null));
    handleAuthCallback().then((result) => {
      if (result?.type === "invite" && result.token) {
        pendingInviteToken = result.token;
        render("invite");
        dialog.showModal();
      } else if (result?.type === "recovery") {
        render("reset");
        dialog.showModal();
      } else if (result?.type === "email_change" && result.user) {
        setUser(result.user);
        render("account");
        dialog.showModal();
        setStatus(tr("emailChanged"), "success");
      } else if (result?.user) {
        setUser(result.user);
        if (isLoginPage() &&
            ["confirmation", "oauth", "invite"].includes(result.type)) {
          window.location.replace("/");
        }
      }
    }).catch((error) => {
      reportAuthError("auth_callback", error);
      if (window.location.hash.includes("token")) {
        render("login");
        dialog.showModal();
        setStatus(tr("failed"), "error");
      }
    });
  }
}
