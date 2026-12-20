import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "./api/client";
import { ErrorText } from "./components/ui";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Setup from "./pages/Setup";
import type { SetupStatus } from "./types";

export default function App() {
  const client = useQueryClient();
  const status = useQuery({ queryKey: ["setup"], queryFn: () => api<SetupStatus>("/setup/status") });
  // O assistente fica montado até o usuário clicar em "abrir o painel".
  const [wizard, setWizard] = useState(false);
  const data = status.data;

  useEffect(() => {
    if (data && !data.completed && (data.authenticated || !data.steps.admin)) setWizard(true);
  }, [data]);

  if (status.error) return <div className="p-4"><ErrorText error={status.error} /></div>;
  if (!data) return null;
  const reload = () => void client.invalidateQueries();

  if (wizard) return <Setup status={data} onDone={() => { setWizard(false); reload(); }} />;
  if (!data.authenticated) return <Login onDone={reload} />;
  return <Home onLogout={reload} />;
}
