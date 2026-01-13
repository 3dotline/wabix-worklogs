import { Action, ActionPanel, Alert, Color, confirmAlert, Detail, Icon, useNavigation } from "@raycast/api";
import { DateTime } from "luxon";
import { Project, SessionLog, TaskType } from "../types";
import { formatDate } from "../utils/formatDate";
import { deleteLog } from "../utils/worklogs";

interface Props {
  log: SessionLog;
  project: Project;
  date: string;
  logIndex: number;
  onDelete: () => void;
}

function getTaskIcon(type: TaskType): Icon {
  switch (type) {
    case TaskType.TASK:
      return Icon.Code;
    case TaskType.BUG_FIX:
      return Icon.Bug;
    case TaskType.CHANGE_REQUEST:
      return Icon.EditShape;
    case TaskType.CALL:
      return Icon.Phone;
    case TaskType.QA:
      return Icon.CheckCircle;
    case TaskType.ADMINISTRATIVE:
      return Icon.Document;
    case TaskType.OTHER:
    default:
      return Icon.QuestionMark;
  }
}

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

export function LogDetailView({ log, project, date, logIndex, onDelete }: Props) {
  const { pop } = useNavigation();
  const duration = formatDuration(log.startTime, log.endTime);

  const handleDelete = async () => {
    const confirmed = await confirmAlert({
      title: "Delete Log",
      message: "Are you sure you want to delete this log entry? This action cannot be undone.",
      primaryAction: {
        title: "Delete",
        style: Alert.ActionStyle.Destructive,
      },
    });

    if (confirmed) {
      await deleteLog(date, project.id, logIndex);
      onDelete();
      pop();
    }
  };

  const markdown = `# ${log.description}

---

**Type:** ${log.type}
**Duration:** ${duration}
**Project:** ${project.name}

**Start:** ${formatDate(log.startTime)}
**End:** ${formatDate(log.endTime)}

${
  log.githubUris?.length
    ? `**Commits:**
${log.githubUris.map((uri, i) => `- [Commit #${i + 1}](${uri})`).join("\n")}`
    : ""
}`;

  return (
    <Detail
      markdown={markdown}
      navigationTitle={`${log.type} - ${project.name}`}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Description" content={log.description} icon={Icon.Clipboard} />
          {log.githubUris?.map((uri, i) => (
            <Action.OpenInBrowser key={uri} title={`Open Commit #${i + 1}`} url={uri} icon={Icon.Globe} />
          ))}
          <Action
            title="Delete Log"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={{ modifiers: ["cmd", "shift"], key: "backspace" }}
            onAction={handleDelete}
          />
        </ActionPanel>
      }
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Type">
            <Detail.Metadata.TagList.Item text={log.type} color={Color.Blue} icon={getTaskIcon(log.type)} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.TagList title="Duration">
            <Detail.Metadata.TagList.Item text={duration} color={Color.Magenta} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Project" text={project.name} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Start" text={formatDate(log.startTime)} />
          <Detail.Metadata.Label title="End" text={formatDate(log.endTime)} />
          {log.githubUris?.length ? (
            <>
              <Detail.Metadata.Separator />
              {log.githubUris.map((uri, i) => (
                <Detail.Metadata.Link key={uri} title={`Commit #${i + 1}`} text="Open" target={uri} />
              ))}
            </>
          ) : null}
        </Detail.Metadata>
      }
    />
  );
}
