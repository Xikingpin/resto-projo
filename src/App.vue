<template>
  <SignUp />
  <UsersList />
</template>

<script>
import SignUp from './components/SignUp.vue'
import UsersList from './components/UsersList.vue'

export default {
  name: 'App',
  components: {
    SignUp,
    UsersList
  }
}
</script>

<style>
#app {
  font-family: Avenir, Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-align: center;
  color: #2c3e50;
  margin-top: 60px;
}
</style>
