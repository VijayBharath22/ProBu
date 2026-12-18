import { defaultTaskColumns } from "@probu/contracts";
import type { createDatabase } from "../db/client.js";
import { taskBoards, taskColumns } from "../db/schema/index.js";

export type Database = ReturnType<typeof createDatabase>["db"];
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export async function provisionTaskBoard(tx: Transaction, projectId: string) {
  const [board] = await tx
    .insert(taskBoards)
    .values({
      projectId,
      name: "Tasks",
      isDefault: true,
    })
    .returning({ id: taskBoards.id });
  await tx.insert(taskColumns).values(
    defaultTaskColumns.map((column, position) => ({
      ...column,
      projectId,
      boardId: board!.id,
      position,
    })),
  );
}
