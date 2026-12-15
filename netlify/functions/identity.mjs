const allowedSignupEmails = () => new Set(
  (process.env.ALI_QX_ALLOWED_SIGNUP_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
);

const isApprovedEmail = (email) =>
  typeof email === "string" && allowedSignupEmails().has(email.trim().toLowerCase());

export default {
  userValidate(event) {
    if (!isApprovedEmail(event.user.email)) {
      return event.deny();
    }
  },

  userSignup(event) {
    if (!isApprovedEmail(event.user.email)) {
      return event.deny();
    }

    return {
      user: {
        ...event.user,
        appMetadata: {
          ...event.user.appMetadata,
          roles: ["member"]
        }
      }
    };
  }
};
