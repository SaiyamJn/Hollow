import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { openDailyNote } from "./api";

/** Opens (or creates) today's note. */
export function useDailyNote({ viaNotebook = false } = {}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: openDailyNote,
    onSuccess: (note) => {
      void queryClient.invalidateQueries({ queryKey: ["notebooks"] });
      // Leaves the notebook in history so Back lands there.
      if (viaNotebook) window.history.pushState(null, "", `/notebooks/${note.notebookId}`);
      navigate(`/notebooks/${note.notebookId}/sections/${note.sectionId}/pages/${note.id}`);
    },
  });
}
