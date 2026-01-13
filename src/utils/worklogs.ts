import { LocalStorage } from "@raycast/api";
import { WorkLogs } from "../types";

export async function deleteLog(date: string, projectId: string, logIndex: number): Promise<boolean> {
  const worklogsStr = await LocalStorage.getItem<string>("worklogs");
  if (!worklogsStr) return false;

  const worklogs: WorkLogs = JSON.parse(worklogsStr);

  if (!worklogs[date]?.[projectId]?.[logIndex]) return false;

  // Remove the log at the specified index
  worklogs[date][projectId].splice(logIndex, 1);

  // Cleanup: remove project if no logs left
  if (worklogs[date][projectId].length === 0) {
    delete worklogs[date][projectId];
  }

  // Cleanup: remove date if no projects left
  if (Object.keys(worklogs[date]).length === 0) {
    delete worklogs[date];
  }

  await LocalStorage.setItem("worklogs", JSON.stringify(worklogs));
  return true;
}
