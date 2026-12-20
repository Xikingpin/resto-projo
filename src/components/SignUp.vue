<template>
  <div class="signup-container">
    <img
      class="logo"
      src="../assets/logo.png"
      alt="logo"
    >
    <h1>Sign Up</h1>

    <div
      v-if="errors.length > 0"
      class="error-container"
    >
      <p
        v-for="(error, index) in errors"
        :key="index"
      >
        {{ error }}
      </p>
    </div>

    <p
      v-if="successMessage"
      class="success-message"
    >
      {{ successMessage }}
    </p>

    <form @submit.prevent="registerUser">
      <div class="form-group">
        <label for="name">Name</label>
        <input
          id="name"
          v-model="name"
          type="text"
          placeholder="Enter your Name"
        >
      </div>
      <div class="form-group">
        <label for="email">Email</label>
        <input
          id="email"
          v-model="email"
          type="email"
          placeholder="Enter your Email"
        >
      </div>
      <div class="form-group">
        <label for="password">Password</label>
        <input
          id="password"
          v-model="password"
          type="password"
          placeholder="Enter your Password"
        >
      </div>
      <div class="form-group">
        <label for="confirm-password">Confirm Password</label>
        <input
          id="confirm-password"
          v-model="confirmPassword"
          type="password"
          placeholder="Confirm your Password"
        >
        <p
          v-if="confirm-password && passwordsMatch"
          class="error-message"
        >
          Passwords match
        </p>
        <p
          v-else-if="confirm-password && !passwordsMatch"
          class="error-message"
        >
          Passwords do not match
        </p>
      </div>
      <button type="submit">
        Create Account
      </button>
    </form>

    <p>Already have an account? <a href="/signin">Sign In</a></p>

    <div class="preview-container">
      <h3>Registering User ...</h3>
      <p>Name: {{ name }}</p>
      <p>Email: {{ email }}</p>
    </div>
  </div>
</template>

<script>
export default {
    name: 'SignUp',
    data() {
        return {
            name: '',
            email: '',
            password: '',
            confirmPassword: '',
            errors: [],
            successMessage: ''
        }
    },
    computed: {
        passwordsMatch() {
            return this.password === this.confirmPassword;
        }
    },
    methods: {
        async registerUser() {
            // first validate form
            if (!this.validateForm()) {
                console.log("Validation failed. User not registered.");
                return;
            }
            const emailExists = await this.checkEmailExists()

            if (emailExists) {
                this.errors.push('This email is already registered')
                return
            }
            // clear previous messages
            this.errors = [];
            this.successMessage = '';

            try {
                // send registration data to JSON Server
                const response = await fetch('http://localhost:3000/users', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        name: this.name,
                        email: this.email,
                        password: this.password
                    })
                })
                // check whether the request succeeded
                if (!response.ok) {
                    throw new Error('Failed to register user');
                }
                // parse the response as JSON
                const newUser = await response.json();

                console.log('Registered user: ', newUser)
                // show success message
                this.successMessage = 'Account created successfully!';

                // clear ther form
                this.name = ''
                this.email = ''
                this.password = ''
                this.confirmPassword = ''
            } catch (error) {
                console.error('Registration error:', error)
            this.errors.push('Something went wrong. Please try again.')
            }
        },

        async checkEmailExists() {
            try {
                const response = await fetch(
                    `http://localhost:3000/users?email=${encodeURIComponent(this.email)}`
                )

                if (!response.ok) {
                    throw new Error('Could not check email')
                }

                const users = await response.json()

                return users.length > 0

            } catch (error) {
                console.error('Email check failed:', error)
                throw error
            }
        },

        validateForm() {
            this.errors = [];
            if (!this.name.trim()) {
                this.errors.push("Name is required");
            }
            if (!this.email.trim()) {
                this.errors.push("Email is required");
            } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email)) {
                this.errors.push("Please enter a valid email address");
            }
            if (!this.password.trim()) {
                this.errors.push("Password is required");
            } else if (this.password.length < 8) {
                this.errors.push("Password must be at least 8 characters long");
            }
            if (!this.confirmPassword.trim()) {
                this.errors.push("Please confirm your password");
            } else if (this.password !== this.confirmPassword) {
                this.errors.push("Passwords do not match");
            }
            return this.errors.length === 0;
        }
    }
}

</script>

<style scoped>
.signup-container {
    max-width: 400px;
    margin: 50px auto;
    padding: 20px;
    border: 1px solid #ccc;
    border-radius: 5px;
    box-shadow: 0 0 10px 0 rgba(0, 0, 0, 0.1);
    background-color: #fff;
    height: 100vh;
}
.logo {
    width: 100%;
    height: 100px;
    object-fit: contain;
}
label {
    display: block;
    margin-bottom: 5px;
}
.form-group {
    margin-bottom: 10px;
}
.form-group input {
    width: 100%;
    padding: 10px;
    border: 1px solid #ccc;
    border-radius: 5px;
}
button {
    width: 100%;
    padding: 10px;
    border: 1px solid #ccc;
    border-radius: 5px;
}
.error-container {
    background-color: #ffe6e6;
    color: #cc0000;
    padding: 10px;
    margin-bottom: 15px;
    border-radius: 5px;
    text-align: left;
}

.error-container p {
    margin: 5px 0;
}
.success-message {
    background-color: #e1f7e7;
    color: #18743a;
    padding: 12px;
    border-radius: 5px;
    margin-bottom: 15px;
}
</style>