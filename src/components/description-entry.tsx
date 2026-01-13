import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useState, useCallback } from "react";
import { Commit, Project, TaskType } from "../types";
import { completeTask } from "../utils/complete-task";
import { fetchCommitDiff, generateDescription, getGeminiApiKey } from "../utils/gemini";
import { GeminiKeyForm } from "./gemini-key-form";

interface Props {
  project: Project;
  taskDetails: {
    endSession: boolean;
    taskType: string;
    startDate: Date | null;
    endDate: Date | null;
  };
  selectedCommits: Commit[];
  repoPath: string;
}

export function DescriptionEntry({ project, taskDetails, selectedCommits, repoPath }: Props) {
  const { push, pop } = useNavigation();
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedDescription, setGeneratedDescription] = useState("");

  const { itemProps, handleSubmit, setValue } = useForm<{ description: string }>({
    onSubmit: async (values) => {
      await completeTask({
        project,
        taskType: taskDetails.taskType as TaskType,
        description: values.description,
        startDate: taskDetails.startDate,
        endDate: taskDetails.endDate,
        endSession: taskDetails.endSession,
        githubUris: selectedCommits.map((c) => c.commitUrl),
      });
    },
    initialValues: {
      description: generatedDescription,
    },
    validation: {
      description: (value) => {
        if (!value) return "Description is required";
      },
    },
  });

  const handleGenerate = useCallback(async () => {
    const apiKey = await getGeminiApiKey();
    if (!apiKey) {
      push(
        <GeminiKeyForm
          onSuccess={() => {
            pop();
            handleGenerate();
          }}
        />,
      );
      return;
    }

    setIsGenerating(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Fetching commit details...",
    });

    try {
      const commitsWithDiffs = selectedCommits.map((commit) => fetchCommitDiff(repoPath, commit.hash, commit.message));

      toast.title = "Generating description...";

      const description = await generateDescription(commitsWithDiffs, apiKey);
      setGeneratedDescription(description);
      setValue("description", description);

      toast.style = Toast.Style.Success;
      toast.title = "Description generated";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to generate";
      toast.message = error instanceof Error ? error.message : "Unknown error";
    } finally {
      setIsGenerating(false);
    }
  }, [selectedCommits, repoPath, push, pop, setValue]);

  return (
    <Form
      isLoading={isGenerating}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Worklog" icon={Icon.CheckCircle} onSubmit={handleSubmit} />
          <Action
            title="Generate with AI"
            icon={Icon.Stars}
            onAction={handleGenerate}
            shortcut={{ modifiers: ["cmd"], key: "g" }}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        text={`${project.name} | ${selectedCommits.length} commit${selectedCommits.length !== 1 ? "s" : ""} selected`}
      />

      <Form.TextArea
        {...itemProps.description}
        title="Description"
        placeholder="Enter a description or use ⌘G to generate with AI"
        enableMarkdown
        autoFocus
        info="Use ⌘ + G to generate with AI"
      />

      <Form.Separator />
      <Form.Description title="Selected Commits" text={selectedCommits.map((c) => `• ${c.message}`).join("\n")} />
    </Form>
  );
}
