import { List, Icon, LocalStorage, Color, ActionPanel, Action, Alert, confirmAlert } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Project, WorkLogs, ActiveSession } from "./types";
import { DateTime } from "luxon";
import { useCallback, useMemo } from "react";
import { deleteLog } from "./utils/worklogs";
import { formatDate } from "./utils/formatDate";

function formatDuration(startTime: number, endTime: number): string {
  const duration = DateTime.fromMillis(endTime).diff(DateTime.fromMillis(startTime), ["hours", "minutes"]);
  const hours = Math.floor(duration.hours);
  const minutes = Math.floor(duration.minutes);

  if (hours > 0 && minutes > 0) {
    return `${hours}h ${minutes}m`;
  } else if (hours > 0) {
    return `${hours}h`;
  } else {
    return `${minutes}m`;
  }
}

export default function Command() {
  const { data: hasToken } = usePromise(async () => {
    const token = await LocalStorage.getItem("token");
    return !!token;
  });

  const {
    data: logs,
    isLoading,
    revalidate,
  } = usePromise(async () => {
    const logs = await LocalStorage.getItem<string>("worklogs");
    if (!logs) return null;
    return JSON.parse(logs) as WorkLogs;
  }, []);

  const { data: projects, isLoading: loadingProjects } = usePromise(
    async () => {
      const savedProjects = await LocalStorage.getItem<string>("projects");
      if (!savedProjects) return [];
      return JSON.parse(savedProjects) as Project[];
    },
    [],
    { execute: hasToken },
  );

  const { data: activeSession } = usePromise(async () => {
    const activeSessionData = await LocalStorage.getItem("activeSession");
    if (!activeSessionData || typeof activeSessionData !== "string") {
      return null;
    }
    return JSON.parse(activeSessionData) as ActiveSession;
  }, []);

  const clearLogs = useCallback(async () => {
    const options: Alert.Options = {
      title: "Clear Worklogs",
      message: "Are you sure you want to clear all worklogs? This action cannot be undone.",
      primaryAction: {
        title: "Clear",
        style: Alert.ActionStyle.Destructive,
      },
      dismissAction: {
        title: "Cancel",
        style: Alert.ActionStyle.Cancel,
      },
    };
    const confirmed = await confirmAlert(options);
    if (!confirmed) return;

    await LocalStorage.removeItem("worklogs");
    await revalidate();
  }, [revalidate]);

  const handleDeleteLog = useCallback(
    async (date: string, projectId: string, logIndex: number) => {
      const confirmed = await confirmAlert({
        title: "Delete Log",
        message: "Are you sure you want to delete this log entry? This action cannot be undone.",
        primaryAction: {
          title: "Delete",
          style: Alert.ActionStyle.Destructive,
        },
      });

      if (confirmed) {
        await deleteLog(date, projectId, logIndex);
        await revalidate();
      }
    },
    [revalidate],
  );

  const allLogsJson = useMemo(() => {
    if (!logs || !projects) return "[]";

    const allLogs = Object.entries(logs)
      .sort(
        ([dateA], [dateB]) =>
          DateTime.fromFormat(dateB, "yyyy-MM-dd").toMillis() - DateTime.fromFormat(dateA, "yyyy-MM-dd").toMillis(),
      )
      .flatMap(([, prj]) =>
        Object.entries(prj)
          .flatMap(([projectId, sessions]) => {
            const project = projects.find((p) => p.id === projectId);
            if (!project) return [];
            return sessions.map((session) => ({ session, project }));
          })
          .sort((a, b) => b.session.startTime - a.session.startTime)
          .map(({ session, project }) => {
            const duration = formatDuration(session.startTime, session.endTime);
            const durationObj = DateTime.fromMillis(session.endTime).diff(
              DateTime.fromMillis(session.startTime),
              ["hours", "minutes"],
            );
            const decimalHours = durationObj.hours + durationObj.minutes / 60;
            const roundedHours = Math.ceil(decimalHours * 2) / 2;

            return {
              project: project.name,
              type: session.type,
              duration,
              hours: parseFloat(decimalHours.toFixed(2)),
              hoursRounded: roundedHours,
              description: session.description,
              start: formatDate(session.startTime),
              end: formatDate(session.endTime),
              ...(session.githubUris?.length ? { githubUris: session.githubUris } : {}),
            };
          }),
      );

    return JSON.stringify(allLogs, null, 2);
  }, [logs, projects]);

  return (
    <List
      searchBarPlaceholder="Search worklogs..."
      navigationTitle="Manage Worklogs"
      isLoading={isLoading || loadingProjects}
      isShowingDetail
    >
      <List.EmptyView
        title="No Worklogs Found"
        description="You don't have any work logs yet. Start a session to begin tracking your work."
        icon={Icon.Clock}
      />

      {activeSession && projects && (
        <List.Section title="Active Session">
          {(() => {
            const project = projects.find((p) => p.id === activeSession.projectId);
            const currentTime = Date.now();
            const totalSessionDuration = DateTime.fromMillis(currentTime).diff(
              DateTime.fromMillis(activeSession.startTime),
              ["hours", "minutes"],
            );

            return (
              <List.Item
                title={project?.name || "Unknown Project"}
                accessories={[
                  {
                    text: `${Math.floor(totalSessionDuration.hours)}h ${Math.floor(totalSessionDuration.minutes)}m`,
                  },
                ]}
                icon={{ source: Icon.Circle, tintColor: Color.Green }}
              />
            );
          })()}
        </List.Section>
      )}

      {!!logs &&
        !!projects &&
        Object.entries(logs)
          .sort(
            ([dateA], [dateB]) =>
              DateTime.fromFormat(dateB, "yyyy-MM-dd").toMillis() - DateTime.fromFormat(dateA, "yyyy-MM-dd").toMillis(),
          )
          .map(([date, prj]) => (
            <List.Section key={date} title={DateTime.fromFormat(date, "yyyy-MM-dd").toFormat("MMMM dd, yyyy")}>
              {Object.entries(prj)
                .flatMap(([projectId, sessions]) => {
                  const project = projects.find((p) => p.id === projectId);
                  if (!project) return [];
                  return sessions.map((session, logIndex) => ({ session, logIndex, project, projectId }));
                })
                .sort((a, b) => b.session.startTime - a.session.startTime)
                .map(({ session, logIndex, project, projectId }) => {
                  const duration = formatDuration(session.startTime, session.endTime);
                  const durationObj = DateTime.fromMillis(session.endTime).diff(
                    DateTime.fromMillis(session.startTime),
                    ["hours", "minutes"],
                  );
                  const decimalHours = durationObj.hours + durationObj.minutes / 60;
                  const roundedHours = Math.ceil(decimalHours * 2) / 2; // Round up to nearest 0.5

                  const logData = {
                    project: project.name,
                    type: session.type,
                    duration,
                    hours: parseFloat(decimalHours.toFixed(2)),
                    hoursRounded: roundedHours,
                    description: session.description,
                    start: formatDate(session.startTime),
                    end: formatDate(session.endTime),
                    ...(session.githubUris?.length ? { githubUris: session.githubUris } : {}),
                  };

                  return (
                    <List.Item
                      key={`${date}-${projectId}-${logIndex}`}
                      title={project.name}
                      accessories={[{ text: duration }, { tag: { value: session.type.padEnd(14), color: Color.Blue } }]}
                      actions={
                        <ActionPanel>
                          <Action.CopyToClipboard
                            title="Copy Log"
                            content={JSON.stringify(logData, null, 2)}
                            icon={Icon.Clipboard}
                          />
                          <Action.CopyToClipboard
                            title="Copy All Logs"
                            content={allLogsJson}
                            icon={Icon.List}
                            shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                          />
                          <Action
                            title="Delete Log"
                            icon={Icon.Trash}
                            style={Action.Style.Destructive}
                            shortcut={{ modifiers: ["cmd"], key: "backspace" }}
                            onAction={() => handleDeleteLog(date, projectId, logIndex)}
                          />
                          <Action
                            title="Clear All Worklogs"
                            style={Action.Style.Destructive}
                            onAction={clearLogs}
                            shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
                            icon={Icon.Trash}
                          />
                        </ActionPanel>
                      }
                      detail={
                        <List.Item.Detail
                          markdown={`### ${session.type}

\`\`\`
Project:    ${project.name}
Duration:   ${duration}
Hours:      ${decimalHours.toFixed(2)} (rounded: ${roundedHours})
Start:      ${formatDate(session.startTime)}
End:        ${formatDate(session.endTime)}${session.githubUris?.length ? `\nCommits:    ${session.githubUris.length}` : ""}
\`\`\`

\`\`\`
${session.description.trim()}
\`\`\``}
                        />
                      }
                    />
                  );
                })}
            </List.Section>
          ))}
    </List>
  );
}
