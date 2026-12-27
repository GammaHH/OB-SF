import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import javax.tools.*;
import javax.lang.model.element.Modifier;
import com.sun.source.tree.*;
import com.sun.source.util.*;

public class AddonAstX {
    static boolean strict;
    static CompilationUnitTree unit;
    static SourcePositions positions;
    static List<Object> classes = new ArrayList<>();

    static final Set<String> LOMBOK = Set.of("Getter", "Setter", "Builder", "Data", "AllArgsConstructor", "NoArgsConstructor", "UtilityClass");

    static final Set<String> finalLocals = new TreeSet<>();

    static void lombok(Map<String, Object> target, ModifiersTree modifiers) {
        if (unit.getImports().stream().noneMatch(entry -> entry.getQualifiedIdentifier().toString().startsWith("lombok."))) return;
        List<Object> names = new ArrayList<>();
        for (AnnotationTree annotation : modifiers.getAnnotations()) {
            String name = annotation.getAnnotationType().toString();
            if (LOMBOK.contains(name)) names.add(name);
        }
        if (!names.isEmpty()) target.put("lombok", names);
    }

    static long line(Tree tree) {
        long at = positions.getStartPosition(unit, tree);
        return at < 0 ? 0 : unit.getLineMap().getLineNumber(at);
    }

    static Map<String, Object> obj(Object... pairs) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) map.put((String) pairs[i], pairs[i + 1]);
        return map;
    }

    static List<Object> exprs(List<? extends ExpressionTree> trees) {
        List<Object> result = new ArrayList<>();
        for (ExpressionTree tree : trees) result.add(expr(tree));
        return result;
    }

    static Object expr(Tree tree) {
        if (tree == null) return null;
        if (tree instanceof LiteralTree t) {
            Object value = t.getValue();
            if (value instanceof Character) value = String.valueOf(value);
            if (value instanceof Double d && !Double.isFinite(d)) return unsupported(tree);
            if (value instanceof Float f && !Float.isFinite(f)) return unsupported(tree);
            return obj("k", "lit", "t", t.getKind().name(), "v", value);
        }
        if (tree instanceof IdentifierTree t) return obj("k", "name", "n", t.getName().toString());
        if (tree instanceof MemberSelectTree t) return obj("k", "select", "o", expr(t.getExpression()), "n", t.getIdentifier().toString());
        if (tree instanceof ParenthesizedTree t) return expr(t.getExpression());
        if (tree instanceof ConditionalExpressionTree t) return obj("k", "cond", "c", expr(t.getCondition()),
            "a", expr(t.getTrueExpression()), "b", expr(t.getFalseExpression()));
        if (tree instanceof TypeCastTree t) return obj("k", "cast", "type", t.getType().toString(), "v", expr(t.getExpression()));
        if (tree instanceof NewClassTree t) {
            Map<String, Object> result = obj("k", "new", "type", t.getIdentifier().toString(), "args", exprs(t.getArguments()), "line", line(t));
            if (t.getClassBody() != null) result.put("anonymous", collect(t.getClassBody(), "", "", "$anonymous", t.getIdentifier().toString()));
            return result;
        }
        if (tree instanceof NewArrayTree t) return obj("k", "newarray", "type", t.getType() == null ? null : t.getType().toString(),
            "init", t.getInitializers() == null ? null : exprs(t.getInitializers()), "dims", exprs(t.getDimensions()));
        if (tree instanceof ArrayAccessTree t) return obj("k", "index", "a", expr(t.getExpression()), "i", expr(t.getIndex()));
        if (tree instanceof MethodInvocationTree t) {
            Tree select = t.getMethodSelect();
            if (select instanceof MemberSelectTree s) return obj("k", "call", "o", expr(s.getExpression()),
                "n", s.getIdentifier().toString(), "args", exprs(t.getArguments()), "line", line(t));
            return obj("k", "call", "o", null, "n", select.toString(), "args", exprs(t.getArguments()), "line", line(t));
        }
        if (tree instanceof LambdaExpressionTree t) {
            List<Object> params = new ArrayList<>();
            List<Object> types = new ArrayList<>();
            for (VariableTree p : t.getParameters()) {
                params.add(p.getName().toString());
                types.add(p.getType() == null ? null : p.getType().toString());
            }
            Object body = t.getBodyKind() == LambdaExpressionTree.BodyKind.EXPRESSION
                ? List.of(obj("k", "return", "v", expr(t.getBody()), "line", line(t)))
                : statements((StatementTree) t.getBody());
            return obj("k", "lambda", "params", params, "types", types, "body", body);
        }
        if (tree instanceof MemberReferenceTree t) return obj("k", "methodref", "o", expr(t.getQualifierExpression()), "n", t.getName().toString());
        if (tree instanceof BinaryTree t) return obj("k", "binary", "op", t.getKind().name(),
            "l", expr(t.getLeftOperand()), "r", expr(t.getRightOperand()));
        if (tree instanceof UnaryTree t) return obj("k", "unary", "op", t.getKind().name(), "v", expr(t.getExpression()));
        if (tree instanceof AssignmentTree t) return obj("k", "assign", "target", expr(t.getVariable()), "v", expr(t.getExpression()));
        if (tree instanceof CompoundAssignmentTree t) return obj("k", "compound", "op", t.getKind().name(),
            "target", expr(t.getVariable()), "v", expr(t.getExpression()));
        if (tree instanceof InstanceOfTree t) return obj("k", "instanceof", "v", expr(t.getExpression()), "type", String.valueOf(t.getType()));
        return unsupported(tree);
    }

    static Map<String, Object> unsupported(Tree tree) {
        Map<String, Object> result = obj("k", "unsupported", "syntax", tree.getKind().name(), "line", line(tree));
        if (strict) result.put("text", tree.toString().replaceAll("\\s+", " "));
        return result;
    }

    static List<Object> statements(StatementTree tree) {
        List<Object> result = new ArrayList<>();
        if (tree == null) return result;
        if (tree instanceof BlockTree block) {
            List<Object> body = new ArrayList<>();
            for (StatementTree s : block.getStatements()) body.addAll(statements(s));
            result.add(obj("k", "block", "body", body, "line", line(tree)));
        } else if (tree instanceof ExpressionStatementTree t) {
            result.add(obj("k", "expr", "v", expr(t.getExpression()), "line", line(t)));
        } else if (tree instanceof VariableTree t) {
            if (t.getInitializer() != null && t.getModifiers().getFlags().contains(Modifier.FINAL) && t.getType() instanceof PrimitiveTypeTree) finalLocals.add(t.getName().toString());
            result.add(obj("k", "var", "n", t.getName().toString(), "type", t.getType() == null ? null : t.getType().toString(),
                "v", expr(t.getInitializer()), "line", line(t)));
        } else if (tree instanceof ReturnTree t) {
            result.add(obj("k", "return", "v", expr(t.getExpression()), "line", line(t)));
        } else if (tree instanceof IfTree t) {
            result.add(obj("k", "if", "c", expr(t.getCondition()), "a", statements(t.getThenStatement()),
                "b", statements(t.getElseStatement()), "line", line(t)));
        } else if (tree instanceof EnhancedForLoopTree t) {
            result.add(obj("k", "foreach", "n", t.getVariable().getName().toString(), "source", expr(t.getExpression()),
                "body", statements(t.getStatement()), "line", line(t)));
        } else if (tree instanceof ForLoopTree t) {
            List<Object> init = new ArrayList<>(), update = new ArrayList<>();
            for (StatementTree s : t.getInitializer()) init.addAll(statements(s));
            for (ExpressionStatementTree s : t.getUpdate()) update.addAll(statements(s));
            result.add(obj("k", "for", "init", init, "c", expr(t.getCondition()), "update", update,
                "body", statements(t.getStatement()), "line", line(t)));
        } else if (tree instanceof WhileLoopTree t) {
            result.add(obj("k", "while", "c", expr(t.getCondition()), "body", statements(t.getStatement()), "line", line(t)));
        } else if (strict && tree instanceof DoWhileLoopTree t) {
            result.add(obj("k", "do", "c", expr(t.getCondition()), "body", statements(t.getStatement()), "line", line(t)));
        } else if (tree instanceof BreakTree t && t.getLabel() == null) {
            result.add(obj("k", "break", "line", line(t)));
        } else if (tree instanceof ContinueTree t && t.getLabel() == null) {
            result.add(obj("k", "continue", "line", line(t)));
        } else if (tree instanceof ThrowTree t) {
            Map<String, Object> thrown = obj("k", "throw", "line", line(t));
            if (strict) thrown.put("v", expr(t.getExpression()));
            result.add(thrown);
        } else if (tree instanceof TryTree t && (strict || t.getResources().isEmpty())) {
            List<Object> catches = new ArrayList<>(), caught = new ArrayList<>(), resources = new ArrayList<>();
            for (CatchTree c : t.getCatches()) {
                catches.add(statements(c.getBlock()));
                caught.add(obj("n", c.getParameter().getName().toString(), "accepts", List.of(c.getParameter().getType().toString().split("\\s*\\|\\s*"))));
            }
            for (Tree r : t.getResources()) {
                if (r instanceof StatementTree s) resources.addAll(statements(s));
                else resources.add(obj("k", "expr", "v", expr(r), "line", line(r)));
            }
            Map<String, Object> attempt = obj("k", "try", "body", statements(t.getBlock()), "catches", catches,
                "finalizer", statements(t.getFinallyBlock()), "line", line(t));
            if (strict && !caught.isEmpty()) attempt.put("caught", caught);
            if (!resources.isEmpty()) attempt.put("resources", resources);
            result.add(attempt);
        } else if (strict && tree instanceof SwitchTree t && t.getCases().stream().allMatch(c -> c.getStatements() != null)) {
            List<Object> cases = new ArrayList<>();
            for (CaseTree c : t.getCases()) {
                List<Object> body = new ArrayList<>();
                for (StatementTree s : c.getStatements()) body.addAll(statements(s));
                cases.add(obj("labels", exprs(c.getExpressions()), "body", body));
            }
            result.add(obj("k", "switch", "v", expr(t.getExpression()), "cases", cases, "line", line(t)));
        } else if (tree instanceof EmptyStatementTree) {
            return result;
        } else {
            Map<String, Object> opaque = unsupported(tree);
            if (strict && tree instanceof LabeledStatementTree t) opaque.put("body", statements(t.getStatement()));
            result.add(opaque);
        }
        return result;
    }

    static Map<String, Object> method(MethodTree method) {
        List<Object> params = new ArrayList<>();
        for (VariableTree p : method.getParameters()) params.add(obj("n", p.getName().toString(), "type", p.getType().toString(),
            "varargs", p.toString().contains("...")));
        List<Object> body = null;
        if (method.getBody() != null) {
            body = new ArrayList<>();
            for (StatementTree s : method.getBody().getStatements()) body.addAll(statements(s));
        }
        return obj("name", method.getName().toString(), "isStatic", method.getModifiers().getFlags().contains(Modifier.STATIC),
            "params", params, "returns", method.getReturnType() == null ? null : method.getReturnType().toString(),
            "body", body, "line", line(method));
    }

    static Map<String, Object> collect(ClassTree tree, String packageName, String file, String name, String superName) {
        List<Object> fields = new ArrayList<>(), methods = new ArrayList<>(), constructors = new ArrayList<>(),
            constants = new ArrayList<>(), blocks = new ArrayList<>(), interfaces = new ArrayList<>();
        for (Tree i : tree.getImplementsClause()) interfaces.add(i.toString());
        boolean isEnum = tree.getKind() == Tree.Kind.ENUM, isInterface = tree.getKind() == Tree.Kind.INTERFACE;
        boolean interleaved = tree.getMembers().stream().anyMatch(member -> member instanceof BlockTree);
        int order = 0;
        for (Tree member : tree.getMembers()) {
            order++;
            if (member instanceof ClassTree nested) {
                String nestedName = nested.getSimpleName().toString();
                Map<String, Object> inner = collect(nested, packageName, file, nestedName,
                    nested.getExtendsClause() == null ? null : nested.getExtendsClause().toString());
                inner.put("outer", name);
                classes.add(inner);
                continue;
            }
            if (member instanceof VariableTree field) {
                boolean constant = isEnum && field.getInitializer() instanceof NewClassTree init
                    && field.getType() != null && field.getType().toString().equals(name)
                    && init.getIdentifier().toString().equals(name);
                if (constant) {
                    NewClassTree init = (NewClassTree) field.getInitializer();
                    constants.add(obj("name", field.getName().toString(), "args", exprs(init.getArguments()), "body", init.getClassBody() == null ? false
                        : strict ? collect(init.getClassBody(), "", "", "$anonymous", name) : true, "line", line(field)));
                } else {
                    boolean isStatic = isInterface || field.getModifiers().getFlags().contains(Modifier.STATIC);
                    Map<String, Object> entry = obj("name", field.getName().toString(), "type", field.getType().toString(),
                        "v", expr(field.getInitializer()), "isStatic", isStatic, "line", line(field));
                    if (isStatic && (isInterface || field.getModifiers().getFlags().contains(Modifier.FINAL))) entry.put("isFinal", true);
                    if (interleaved) entry.put("order", order);
                    lombok(entry, field.getModifiers());
                    fields.add(entry);
                }
            } else if (member instanceof MethodTree m) {
                (m.getName().contentEquals("<init>") ? constructors : methods).add(method(m));
            } else if (member instanceof BlockTree block) {
                blocks.add(obj("isStatic", block.isStatic(), "body", statements(block), "line", line(block), "order", order));
            }
        }
        Map<String, Object> result = obj("name", name, "kind", tree.getKind().name(), "package", packageName, "file", file, "extends", superName,
            "interfaces", interfaces, "constants", constants, "fields", fields, "methods", methods,
            "constructors", constructors, "blocks", blocks);
        lombok(result, tree.getModifiers());
        return result;
    }

    static void json(Object value, StringBuilder out) {
        if (value == null) out.append("null");
        else if (value instanceof String s) {
            out.append('"');
            for (int i = 0; i < s.length(); i++) {
                char c = s.charAt(i);
                if (c == '"' || c == '\\') out.append('\\').append(c);
                else if (c < 0x20 || c > 0x7e) out.append(String.format("\\u%04x", (int) c));
                else out.append(c);
            }
            out.append('"');
        } else if (value instanceof Number || value instanceof Boolean) out.append(value);
        else if (value instanceof Map<?, ?> map) {
            out.append('{');
            boolean first = true;
            for (var entry : map.entrySet()) {
                if (!first) out.append(',');
                first = false;
                json(String.valueOf(entry.getKey()), out);
                out.append(':');
                json(entry.getValue(), out);
            }
            out.append('}');
        } else if (value instanceof List<?> list) {
            out.append('[');
            boolean first = true;
            for (Object element : list) {
                if (!first) out.append(',');
                first = false;
                json(element, out);
            }
            out.append(']');
        } else json(value.toString(), out);
    }

    public static void main(String[] args) throws Exception {
        Path root = Path.of(args[0]).toRealPath(), output = Path.of(args[1]);
        strict = args.length > 2 && args[2].equals("strict");
        List<Path> files;
        try (var walk = Files.walk(root)) {
            files = walk.filter(p -> p.toString().endsWith(".java") && Files.isRegularFile(p) && !Files.isSymbolicLink(p))
                .sorted(Comparator.comparing(p -> root.relativize(p).toString().replace('\\', '/'))).toList();
        }
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        DiagnosticCollector<JavaFileObject> diagnostics = new DiagnosticCollector<>();
        List<Object> errors = new ArrayList<>();
        try (StandardJavaFileManager manager = compiler.getStandardFileManager(diagnostics, null, StandardCharsets.UTF_8)) {
            JavacTask task = (JavacTask) compiler.getTask(null, manager, diagnostics, List.of("-proc:none"), null,
                manager.getJavaFileObjectsFromPaths(files));
            positions = Trees.instance(task).getSourcePositions();
            for (CompilationUnitTree parsed : task.parse()) {
                unit = parsed;
                String file = root.relativize(Path.of(parsed.getSourceFile().toUri())).toString().replace('\\', '/');
                String packageName = parsed.getPackageName() == null ? "" : parsed.getPackageName().toString();
                List<Object> imports = new ArrayList<>();
                for (ImportTree entry : parsed.getImports())
                    if (entry.isStatic()) imports.add(entry.getQualifiedIdentifier().toString());
                for (Tree type : parsed.getTypeDecls()) {
                    if (type instanceof ClassTree tree) {
                        finalLocals.clear();
                        Map<String, Object> cls = collect(tree, packageName, file, tree.getSimpleName().toString(),
                            tree.getExtendsClause() == null ? null : tree.getExtendsClause().toString());
                        cls.put("staticImports", imports);
                        if (strict && !finalLocals.isEmpty()) cls.put("finalLocals", new ArrayList<>(finalLocals));
                        classes.add(cls);
                    }
                }
            }
        }
        for (var diagnostic : diagnostics.getDiagnostics())
            if (diagnostic.getKind() == Diagnostic.Kind.ERROR) errors.add(diagnostic.getMessage(null));
        StringBuilder out = new StringBuilder();
        json(obj("schema", "OB-SF Addon AST X1", "files", files.size(), "classes", classes, "errors", errors), out);
        Files.writeString(output, out, StandardCharsets.UTF_8);
    }
}
