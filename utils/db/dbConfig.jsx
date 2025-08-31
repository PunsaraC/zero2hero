
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";
const sql = neon(
  "postgresql://zerotohero_owner:npg_pCHYIR4ZLc0m@ep-dry-water-a46tvv3b-pooler.us-east-1.aws.neon.tech/zerotohero?sslmode=require"
);
export const db = drizzle(sql, { schema });
