export function validateConfirmation(event) {
  const { passwordConfirmation, password } = event.currentTarget.elements;
  if (!passwordConfirmation) return;
  const matches = !passwordConfirmation.value || passwordConfirmation.value === password.value;
  passwordConfirmation.setCustomValidity(matches ? '' : 'Passwords must match.');
}

export function RegistrationFields() {
  return <>
    <input name="name" placeholder="Name" aria-label="Name" autoComplete="name" maxLength="80" required />
    <input name="email" type="email" placeholder="Email" aria-label="Email" autoComplete="email" maxLength="254" required />
    <div className="auth-password">
      <input name="password" type="password" placeholder="Password" aria-label="Password" autoComplete="new-password" minLength="8" maxLength="16" pattern="(?=.*\p{Lu})(?=.*[\p{P}\p{S}])[^\s]{8,16}" aria-describedby="password-requirements" required />
      <p id="password-requirements" className="muted">Use 8–16 characters without spaces, including an uppercase letter and a special character like %.</p>
    </div>
    <input name="passwordConfirmation" type="password" placeholder="Confirm password" aria-label="Confirm password" autoComplete="new-password" minLength="8" maxLength="16" required />
  </>;
}
