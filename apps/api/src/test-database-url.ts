/** The API tests' own database, on the local Postgres from docker-compose.yml. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://formfuel:formfuel_dev@localhost:54330/formfuel_test";
