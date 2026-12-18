const { url, publishableKey } = window.simplifyAiConfig;
const login = document.getElementById('login');
const signIn = document.getElementById('sign-in');
const toolbar = document.getElementById('toolbar');
const frame = document.getElementById('workspace');
const status = document.getElementById('status');
let viewRequest = 0;
let session = null;

if (!url || !publishableKey || !window.supabase) {
  login.hidden = true;
  status.textContent = 'The workspace sign-in is awaiting configuration.';
} else {
  const client = window.supabase.createClient(url, publishableKey);

  function clearFrame() {
    frame.hidden = true;
    frame.removeAttribute('srcdoc');
  }

  async function loadPage() {
    const request = ++viewRequest;
    const user = session?.user;
    clearFrame();
    signIn.hidden = Boolean(user);
    toolbar.hidden = !user;
    status.textContent = user ? 'Loading workspace…' : '';
    if (!user) return;

    const route = location.hash.slice(1) || 'index.html';
    const [page, anchor] = route.split('/');
    if (!/^[a-z0-9-]+[.]html$/.test(page)) {
      location.hash = 'index.html';
      return;
    }
    const { data, error } = await client.from('simplifyai_pages')
      .select('html').eq('slug', page).maybeSingle();
    if (request !== viewRequest) return;
    if (error) {
      status.textContent = 'Dashboard database error (' + (error.code || 'unknown') + '): ' + error.message;
      return;
    }
    if (!data) {
      const membership = await client.from('simplifyai_members')
        .select('user_id').eq('user_id', user.id).maybeSingle();
      if (request !== viewRequest) return;
      const identity = ' Signed in as ' + user.email + ' (user ' + user.id + ').';
      if (membership.error) {
        status.textContent = 'Membership database error: ' + membership.error.message + identity;
      } else if (!membership.data) {
        status.textContent = 'This signed-in account has no approved workspace membership.' + identity;
      } else {
        status.textContent = 'Membership is approved, but Supabase returned no dashboard page for ' + page + '. Check the imported pages and page access policy.' + identity;
      }
      return;
    }
    const documentForFrame = new DOMParser().parseFromString(data.html, 'text/html');
    const account = documentForFrame.createElement('script');
    account.textContent = 'window.simplifyAiAccount = ' + JSON.stringify(user.id) + ';';
    documentForFrame.head.prepend(account);
    frame.onload = () => {
      if (request !== viewRequest) return;
      const inner = frame.contentDocument;
      inner.addEventListener('click', event => {
        const link = event.target.closest('a');
        if (!link) return;
        const href = link.getAttribute('href') || '';
        if (/^[a-z0-9-]+[.]html(?:#[a-z0-9-]+)?$/.test(href)) {
          event.preventDefault();
          location.hash = href.replace('#', '/');
        } else if (/^https:\/\//.test(href)) {
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
        }
      });
      if (anchor) inner.getElementById(anchor)?.scrollIntoView();
    };
    frame.srcdoc = '<!doctype html>' + documentForFrame.documentElement.outerHTML;
    frame.hidden = false;
    status.textContent = '';
  }

  client.auth.onAuthStateChange((event, current) => {
    const sameUser = session?.user.id === current?.user.id;
    session = current;
    if (event === 'INITIAL_SESSION' || !sameUser) setTimeout(loadPage, 0);
  });

  login.addEventListener('submit', async event => {
    event.preventDefault();
    const button = login.querySelector('button');
    const credentials = Object.fromEntries(new FormData(login));
    credentials.email = credentials.email.trim();
    button.disabled = true;
    try {
      const { error } = await client.auth.signInWithPassword(credentials);
      if (error) {
        const messages = {
          email_not_confirmed: 'Your email is not confirmed. Confirm this user in Supabase Authentication, then try again.',
          invalid_credentials: 'Supabase could not match this email and password. Check the user exists in this project and use the password set for that user.',
          over_request_rate_limit: 'Too many sign-in attempts. Wait a moment and try again.'
        };
        status.textContent = messages[error.code] || error.message || 'Sign-in failed. Please try again.';
      }
      else login.reset();
    } catch {
      status.textContent = 'The sign-in service could not be reached.';
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById('email-link').addEventListener('click', async event => {
    const emailField = login.elements.namedItem('email');
    if (!emailField.reportValidity()) return;
    const button = event.currentTarget;
    button.disabled = true;
    status.textContent = 'Requesting a sign-in link…';
    try {
      const { error } = await client.auth.signInWithOtp({
        email: emailField.value.trim(),
        options: {
          shouldCreateUser: false,
          emailRedirectTo: 'https://tberbs443.github.io/simplifyai-login/'
        }
      });
      status.textContent = error ? error.message : 'Check your email and open the new link in this browser.';
    } catch {
      status.textContent = 'The sign-in service could not be reached.';
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById('sign-out').addEventListener('click', async () => {
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) status.textContent = 'Could not sign out. Please try again.';
    else history.replaceState(null, '', location.pathname + location.search);
  });
  addEventListener('hashchange', loadPage);
}
