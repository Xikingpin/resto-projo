<template>
  <div class="users-container">
    <h2>User Management</h2>
    <p>Manage users registered in Resto Pro.</p>

    <table>
      <thead>
        <tr>
          <th>ID</th>
          <th>Name</th>
          <th>Email</th>
        </tr>
      </thead>

      <tbody>
        <tr
          v-for="user in users"
          :key="user.id"
        >
          <td>{{ user.id }}</td>
          <td>{{ user.name }}</td>
          <td>{{ user.email }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script>
export default {
    name: 'UsersList',

    data() {
        return {
            users: []
        }
    },
    async mounted() {
        const response = await fetch('http://localhost:3000/users')

        const data = await response.json()

        this.users = data

        console.log(this.users)
    }
}
</script>

<style scoped>
.users-container {
  max-width: 900px;
  margin: 30px auto;
  padding: 20px;
}

table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 20px;
}

th, td {
  padding: 12px;
  text-align: left;
  border-bottom: 1px solid #ddd;
}

th {
  background-color: #f2f2f2;
}
</style>