"use client";

import { useMemo, useState } from "react";

type ProjectOption = {
  id: string;
  name: string;
  code: string;
};

type TowerOption = {
  id: string;
  projectId: string;
  name: string;
  code: string;
};

type Props = {
  projects: ProjectOption[];
  towers: TowerOption[];
  initialProjectId?: string;
  initialTowerId?: string | null;
  idPrefix: string;
};

export default function ProjectTowerFields({
  projects,
  towers,
  initialProjectId = "",
  initialTowerId = "",
  idPrefix,
}: Props) {
  const [projectId, setProjectId] = useState(initialProjectId);
  const [towerId, setTowerId] = useState(initialTowerId ?? "");

  const projectTowers = useMemo(
    () => towers.filter((tower) => tower.projectId === projectId),
    [towers, projectId],
  );

  function handleProjectChange(nextProjectId: string) {
    setProjectId(nextProjectId);
    // A tower from the previously selected project must never remain selected.
    setTowerId("");
  }

  return (
    <>
      <label htmlFor={`${idPrefix}-project`}>Property</label>
      <select
        id={`${idPrefix}-project`}
        name="projectId"
        value={projectId}
        onChange={(event) => handleProjectChange(event.target.value)}
        required
      >
        <option value="" disabled>Select property</option>
        {projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name} ({project.code})
          </option>
        ))}
      </select>

      <label htmlFor={`${idPrefix}-tower`}>Tower</label>
      <select
        id={`${idPrefix}-tower`}
        name="towerId"
        value={towerId}
        onChange={(event) => setTowerId(event.target.value)}
        disabled={!projectId}
      >
        <option value="">No tower / not applicable</option>
        {projectTowers.map((tower) => (
          <option key={tower.id} value={tower.id}>
            {tower.name} ({tower.code})
          </option>
        ))}
      </select>
      {projectId && projectTowers.length === 0 && (
        <small>No towers are assigned to this property.</small>
      )}
    </>
  );
}
