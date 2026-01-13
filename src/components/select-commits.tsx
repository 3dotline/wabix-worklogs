import { Action, ActionPanel, Color, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { Commit, Project } from "../types";
import { useExec } from "@raycast/utils";
import { useState } from "react";
import { formatDate } from "../utils/formatDate";
import { DateTime } from "luxon";
import { DescriptionEntry } from "./description-entry";

interface Props {
  project: Project;
  taskDetails: {
    endSession: boolean;
    description?: string;
    taskType: string;
    startDate: Date | null;
    endDate: Date | null;
  };
}

export function SelectCommits({ project, taskDetails }: Props) {
  const { push } = useNavigation();
  const [selected, setSelected] = useState(project.repositories[0]);
  const [selectedCommits, setSelectedCommits] = useState<Commit[]>([]);

  const handleContinue = () => {
    if (selectedCommits.length === 0) {
      showToast({
        style: Toast.Style.Failure,
        title: "No commits selected",
        message: "Please select at least one commit to continue.",
      });
      return;
    }

    push(
      <DescriptionEntry
        project={project}
        taskDetails={taskDetails}
        selectedCommits={selectedCommits}
        repoPath={selected.url}
      />,
    );
  };

  const { data: remoteData, isLoading: remoteLoading } = useExec("git", ["config", "--get", "remote.origin.url"], {
    cwd: selected.url,
    execute: !!selected,
    parseOutput: ({ stdout, stderr }) => {
      if (stderr) throw new Error(`Failed to extract remote URL: ${stderr}`);

      let url = stdout.replace(/\r?\n/g, "").trim();
      url = url.replace(/\.git(\/)?$/, "");

      if (url.startsWith("git@")) {
        url = url.replace(/^git@([^:]+):/, "https://$1/");
      } else if (url.startsWith("ssh://")) {
        url = url.replace(/^ssh:\/\/(git@)?/, "https://");
      }

      return url;
    },
  });

  const { data: gitUser, isLoading: gitUserLoading } = useExec("git", ["config", "user.name"], {
    cwd: selected.url,
    execute: !!selected,
    parseOutput: ({ stdout, stderr }) => {
      if (stderr) throw new Error(`Failed to get git user: ${stderr}`);
      return stdout.trim();
    },
  });

  const { data: commits, isLoading } = useExec(
    "git",
    ["log", "-n 150", "--pretty=format:%H|%an|%ad|%s", "--date=iso"],
    {
      cwd: selected.url,
      execute: !!selected && !!remoteData && !!gitUser,
      parseOutput: ({ stdout, stderr }) => {
        if (stderr) throw new Error(`Failed to extract commits: ${stderr}`);

        const lines = stdout.trim().split("\n");
        if (lines.length === 1 && lines[0] === "") {
          return {};
        }

        const allCommits = lines.map((line) => {
          const [hash, author, date, ...messageParts] = line.split("|");
          const message = messageParts.join("|").trim();

          const commit = {
            hash: hash.trim(),
            author: author.trim(),
            message,
            date: date.trim(),
            commitUrl: "",
          };
          if (remoteData) {
            commit.commitUrl = `${remoteData}/commit/${hash.trim()}`;
          }

          return commit;
        });

        // Filter to show only current user's commits
        const myCommits = allCommits.filter((commit) => commit.author === gitUser);

        // Group commits by day
        const groupedCommits: { [key: string]: Commit[] } = {};
        myCommits.forEach((commit) => {
          const day = DateTime.fromJSDate(new Date(commit.date)).toFormat("yyyy-MM-dd");
          if (!groupedCommits[day]) {
            groupedCommits[day] = [];
          }
          groupedCommits[day].push(commit);
        });

        return groupedCommits;
      },
      onError: () => {
        showToast({
          style: Toast.Style.Failure,
          title: "Error executing git log command",
        });
      },
    },
  );

  const toggleCommit = (commit: Commit) => {
    const isSelected = selectedCommits.some((c) => c.hash === commit.hash);
    if (isSelected) {
      setSelectedCommits((prev) => prev.filter((c) => c.hash !== commit.hash));
    } else {
      setSelectedCommits((prev) => [...prev, commit]);
    }
  };

  return (
    <List
      isLoading={isLoading || remoteLoading || gitUserLoading}
      navigationTitle="Select commits"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Dropdown With Items"
          onChange={(newValue) => {
            const selectedRepository = project.repositories.find((repository) => repository.url === newValue);
            if (!selectedRepository) return;
            setSelected(selectedRepository);
          }}
        >
          {project.repositories.map((repository) => (
            <List.Dropdown.Item key={repository.name} title={repository.name} value={repository.url} />
          ))}
        </List.Dropdown>
      }
      filtering={{ keepSectionOrder: true }}
      isShowingDetail
    >
      <List.EmptyView
        title="No commits found"
        description="No commits found for the current user in this repository."
        icon={Icon.MagnifyingGlass}
      />
      {!!commits &&
        Object.keys(commits)
          .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())
          .map((day) => {
            const dayCommits = commits[day];
            if (!Array.isArray(dayCommits) || dayCommits.length === 0) {
              return null;
            }

            return (
              <List.Section key={day} title={DateTime.fromFormat(day, "yyyy-MM-dd").toFormat("EEEE, MMMM d, yyyy")}>
                {dayCommits.map((commit) => {
                  const isSelected = selectedCommits.some((c) => c.hash === commit.hash);

                  return (
                    <List.Item
                      key={commit.hash}
                      title={DateTime.fromJSDate(new Date(commit.date)).toFormat("HH:mm")}
                      subtitle={commit.message}
                      icon={{
                        source: isSelected ? Icon.Checkmark : Icon.Circle,
                        tintColor: isSelected ? Color.Green : Color.PrimaryText,
                      }}
                      actions={
                        <ActionPanel>
                          <Action
                            title={isSelected ? "Unselect" : "Select"}
                            icon={isSelected ? Icon.XMarkCircle : Icon.Checkmark}
                            onAction={() => toggleCommit(commit)}
                          />
                          <Action title="Continue" icon={Icon.ArrowRight} onAction={handleContinue} />
                          <Action.OpenInBrowser
                            url={commit.commitUrl}
                            title="Open Commit in Browser"
                            icon={Icon.Globe}
                            shortcut={{ modifiers: ["cmd"], key: "o" }}
                          />
                          <Action.CopyToClipboard
                            content={commit.commitUrl}
                            title="Copy Commit URL"
                            icon={Icon.Clipboard}
                            shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                          />
                        </ActionPanel>
                      }
                      detail={
                        <List.Item.Detail
                          metadata={
                            <List.Item.Detail.Metadata>
                              <List.Item.Detail.Metadata.Label title="Commit" text={commit.hash} />
                              <List.Item.Detail.Metadata.Label title="Author" text={commit.author} />
                              <List.Item.Detail.Metadata.Label title="Date" text={formatDate(commit.date)} />
                              <List.Item.Detail.Metadata.Label title="Message" text={commit.message} />
                              <List.Item.Detail.Metadata.Link
                                title="Commit URL"
                                text={commit.commitUrl}
                                target={commit.commitUrl}
                              />
                              <List.Item.Detail.Metadata.Separator />

                              <List.Item.Detail.Metadata.TagList title="Task Type">
                                <List.Item.Detail.Metadata.TagList.Item
                                  text={taskDetails.taskType}
                                  color={Color.Blue}
                                />
                              </List.Item.Detail.Metadata.TagList>
                              {taskDetails.startDate && (
                                <List.Item.Detail.Metadata.TagList title="Adjusted Start Date">
                                  <List.Item.Detail.Metadata.TagList.Item
                                    text={formatDate(taskDetails.startDate.toString())}
                                    color={Color.Yellow}
                                  />
                                </List.Item.Detail.Metadata.TagList>
                              )}
                              {taskDetails.endDate && (
                                <List.Item.Detail.Metadata.TagList title="Adjusted End Date">
                                  <List.Item.Detail.Metadata.TagList.Item
                                    text={formatDate(taskDetails.endDate.toString())}
                                    color={Color.Yellow}
                                  />
                                </List.Item.Detail.Metadata.TagList>
                              )}
                              <List.Item.Detail.Metadata.TagList title="End Session">
                                <List.Item.Detail.Metadata.TagList.Item
                                  text={taskDetails.endSession ? "Yes" : "No"}
                                  color={taskDetails.endSession ? Color.Green : Color.PrimaryText}
                                />
                              </List.Item.Detail.Metadata.TagList>
                            </List.Item.Detail.Metadata>
                          }
                        />
                      }
                    />
                  );
                })}
              </List.Section>
            );
          })}
    </List>
  );
}
