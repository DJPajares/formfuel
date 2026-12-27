import {
  defineConfig as defineOrmConfig,
  postgres17,
  postgresDriver,
  prisma7Schema,
} from "@prisma/orm-postgres/config";
import { definePrismaConfig } from "prisma/config";

// Prisma 8 CLI settings, used only for `prisma contract emit`: it turns the schema into the contract
// that src/orm.ts loads. Prisma 7 still owns the schema and migrations (prisma7.config.ts, ADR 0005).
export default definePrismaConfig({
  orm: defineOrmConfig({
    // Written by scripts/contract-schema.ts.
    contract: prisma7Schema("src/generated/prisma8/schema.prisma", {
      requiredCapabilities: [...postgres17, ...postgresDriver],
    }),
    output: "src/generated/prisma8",
  }),
});
