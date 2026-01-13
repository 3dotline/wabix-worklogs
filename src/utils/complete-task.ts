import { LocalStorage, PopToRootType, showHUD, showToast, Toast } from "@raycast/api";
import { DateTime } from "luxon";
import { ActiveSession, Project, SessionLog, TaskType, WorkLogs } from "../types";

export interface CompleteTaskParams {
  project: Project;
  taskType: TaskType;
  description: string;
  startDate: Date | null;
  endDate: Date | null;
  endSession: boolean;
  githubUris?: string[];
}

export async function completeTask(params: CompleteTaskParams): Promise<boolean> {
  const { project, taskType, description, startDate, endDate, endSession, githubUris = [] } = params;

  const activeSession = await LocalStorage.getItem("activeSession");
  if (!activeSession) {
    await showToast(Toast.Style.Failure, "No active session");
    return false;
  }

  if (typeof activeSession !== "string") {
    await showToast(Toast.Style.Failure, "Invalid active session");
    await LocalStorage.removeItem("activeSession");
    return false;
  }

  const session: ActiveSession = JSON.parse(activeSession);
  if (!session.logs?.length) session.logs = [];

  const startTime = new Date(startDate ?? session.logs[session.logs.length - 1]?.endTime ?? session.startTime);
  const endTime = new Date(endDate || new Date().getTime());

  const sessionLog: SessionLog = {
    projectId: project.id,
    description,
    startTime: startTime.getTime(),
    endTime: endTime.getTime(),
    githubUris,
    type: taskType,
  };

  const newActiveSession: ActiveSession = {
    logs: [...session.logs, sessionLog],
    startTime: session.startTime,
    projectId: session.projectId,
  };

  if (endSession) {
    await LocalStorage.removeItem("activeSession");
    const worklogs = await LocalStorage.getItem<string>("worklogs");
    const worklogsObj: WorkLogs = worklogs ? JSON.parse(worklogs) : {};

    const sessionDate = DateTime.fromMillis(session.startTime).toFormat("yyyy-MM-dd");

    const newWorklogs = {
      ...worklogsObj,
      [sessionDate]: {
        ...(worklogsObj[sessionDate] || {}),
        [project.id]: [...(worklogsObj[sessionDate]?.[project.id] || []), ...newActiveSession.logs],
      },
    };

    await LocalStorage.setItem("worklogs", JSON.stringify(newWorklogs));
  } else {
    await LocalStorage.setItem("activeSession", JSON.stringify(newActiveSession));
  }

  const duration = DateTime.fromJSDate(endTime).diff(DateTime.fromJSDate(startTime), ["hours"]).toObject().hours;

  showHUD(`Task saved, ${duration?.toFixed(2)} hours`, {
    popToRootType: PopToRootType.Immediate,
    clearRootSearch: true,
  });

  return true;
}
