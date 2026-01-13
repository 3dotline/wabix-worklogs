import { Action, ActionPanel, Form } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { setGeminiApiKey } from "../utils/gemini";

interface Props {
  onSuccess?: () => void;
}

export function GeminiKeyForm({ onSuccess }: Props) {
  const { itemProps, handleSubmit } = useForm<{ apiKey: string }>({
    onSubmit: async (values) => {
      await setGeminiApiKey(values.apiKey);
      onSuccess?.();
    },
    validation: {
      apiKey: FormValidation.Required,
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Api Key" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Enter your Gemini API key to enable AI-powered description generation." />
      <Form.Description text="Get your free API key at: https://aistudio.google.com/apikey" />
      <Form.PasswordField title="Gemini API Key" placeholder="AIza..." {...itemProps.apiKey} />
    </Form>
  );
}
