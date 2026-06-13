import { Project } from "ts-morph";

export function parseAngularFile(filePath) {
  const project = new Project();

  const sourceFile =
    project.addSourceFileAtPath(filePath);

  const classes = sourceFile.getClasses();

  if (!classes.length) {
    return null;
  }

  const classObj = classes[0];

  const methods = classObj
    .getMethods()
    .map(m => ({
      name: m.getName(),
      body: m.getBodyText()
    }));

  return {
    className: classObj.getName(),
    methods
  };
}