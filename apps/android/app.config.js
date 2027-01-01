module.exports = ({ config }) => {
  const projectId = process.env.EXPO_PROJECT_ID?.trim() || require("./expo-project.json").projectId;
  if (projectId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId)) {
    throw new Error("EXPO_PROJECT_ID deve ser um UUID válido.");
  }
  return {
    ...config,
    ...(projectId ? {
      extra: { ...config.extra, eas: { ...config.extra?.eas, projectId } },
      updates: { enabled: true, url: `https://u.expo.dev/${projectId}` }
    } : { updates: { enabled: false } })
  };
};
