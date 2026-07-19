/* ============================================================
   auth.js
   VitalEdge Medical Frontend Authentication
   Works with your Node.js backend

   Backend Endpoints
   POST   /api/auth/register
   POST   /api/auth/login
   GET    /api/auth/me
   POST   /api/auth/logout
============================================================ */

const API_URL = "http://localhost:4000/api/auth";

/* -----------------------------------------------------------
   Register
------------------------------------------------------------ */
async function registerRequest(name, email, password) {

    try {

        const response = await fetch(`${API_URL}/register`, {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                name,
                email,
                password
            })

        });

        const data = await response.json();

        if (!response.ok) {

            return {
                ok: false,
                error: data.error || "Registration failed"
            };

        }

        localStorage.setItem("token", data.token);
        localStorage.setItem("user", JSON.stringify(data.user));

        return {
            ok: true,
            user: data.user,
            token: data.token
        };

    }

    catch (err) {

        console.error(err);

        return {
            ok: false,
            error: "Unable to connect to server."
        };

    }

}


/* -----------------------------------------------------------
   Login
------------------------------------------------------------ */
async function loginRequest(email, password) {

    try {

        const response = await fetch(`${API_URL}/login`, {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                email,
                password
            })

        });

        const data = await response.json();

        if (!response.ok) {

            return {
                ok: false,
                error: data.error || "Incorrect email or password"
            };

        }

        localStorage.setItem("token", data.token);
        localStorage.setItem("user", JSON.stringify(data.user));

        return {
            ok: true,
            user: data.user,
            token: data.token
        };

    }

    catch (err) {

        console.error(err);

        return {
            ok: false,
            error: "Unable to connect to server."
        };

    }

}


/* -----------------------------------------------------------
   Get Logged-in User
------------------------------------------------------------ */
async function getCurrentUser() {

    const token = localStorage.getItem("token");

    if (!token) {

        return null;

    }

    try {

        const response = await fetch(`${API_URL}/me`, {

            method: "GET",

            headers: {
                "x-auth-token": token
            }

        });

        const data = await response.json();

        if (!response.ok) {

            localStorage.removeItem("token");
            localStorage.removeItem("user");

            return null;

        }

        localStorage.setItem("user", JSON.stringify(data.user));

        return data.user;

    }

    catch (err) {

        console.error(err);

        return null;

    }

}


/* -----------------------------------------------------------
   Logout
------------------------------------------------------------ */
async function logout() {

    const token = localStorage.getItem("token");

    if (token) {

        try {

            await fetch(`${API_URL}/logout`, {

                method: "POST",

                headers: {
                    "x-auth-token": token
                }

            });

        }

        catch (err) {

            console.error(err);

        }

    }

    localStorage.removeItem("token");
    localStorage.removeItem("user");

    window.location.href = "login.html";

}


/* -----------------------------------------------------------
   Helpers
------------------------------------------------------------ */

function getToken() {

    return localStorage.getItem("token");

}


function getUser() {

    const user = localStorage.getItem("user");

    return user ? JSON.parse(user) : null;

}


function isLoggedIn() {

    return !!localStorage.getItem("token");

}


/* -----------------------------------------------------------
   Protect Pages
------------------------------------------------------------ */
async function requireLogin() {

    const user = await getCurrentUser();

    if (!user) {

        window.location.href = "login.html";

    }

}


/* -----------------------------------------------------------
   Auto-load user if token exists
------------------------------------------------------------ */
window.addEventListener("load", async () => {

    if (localStorage.getItem("token")) {

        await getCurrentUser();

    }

});


/* -----------------------------------------------------------
   Export
------------------------------------------------------------ */
window.registerRequest = registerRequest;
window.loginRequest = loginRequest;
window.logout = logout;
window.getCurrentUser = getCurrentUser;
window.getToken = getToken;
window.getUser = getUser;
window.isLoggedIn = isLoggedIn;
window.requireLogin = requireLogin;

/* -----------------------------------------------------------
   Aliases
   dashboard.html and cart.js call getCustomerUser()/getCustomerToken()
   — those names never existed here, which is why the dashboard hung
   on "Loading…" (dashboard.html crashed with a ReferenceError on the
   undefined call, killing the rest of that script block, including
   the code that fetches and renders orders) and why checkout kept
   bouncing back to login.html (cart.js's typeof guard swallowed the
   ReferenceError and just silently treated every logged-in user as
   logged out). Aliasing them here fixes both without renaming
   anything else.
------------------------------------------------------------ */
window.getCustomerUser = getUser;
window.getCustomerToken = getToken;