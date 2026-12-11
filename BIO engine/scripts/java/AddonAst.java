import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import javax.tools.*;
import com.sun.source.tree.*;
import com.sun.source.util.*;

public class AddonAst {
    static CompilationUnitTree unit;
    static SourcePositions positions;

    static long line(Tree tree) {
        return unit.getLineMap().getLineNumber(positions.getStartPosition(unit, tree));
    }

    static List<Object> statements(StatementTree tree) {
        List<Object> result = new ArrayList<>();
        if (tree == null) return result;
        if (tree instanceof TryTree attempt) {
            result.addAll(statements(attempt.getBlock()));
        } else if (tree instanceof BlockTree block) {
            for (StatementTree statement : block.getStatements()) result.addAll(statements(statement));
        } else if (tree instanceof ExpressionStatementTree t) {
            result.add(SlimefunAst.obj("kind", "expr", "expr", SlimefunAst.expr(t.getExpression()), "line", line(t), "assigned", assigned(t)));
        } else if (tree instanceof VariableTree t) {
            result.add(SlimefunAst.obj("kind", "var", "name", t.getName().toString(), "value", SlimefunAst.expr(t.getInitializer()), "line", line(t)));
        } else if (tree instanceof ReturnTree t) {
            result.add(SlimefunAst.obj("kind", "return", "value", SlimefunAst.expr(t.getExpression()), "line", line(t)));
        } else if (tree instanceof IfTree t) {
            result.add(SlimefunAst.obj("kind", "if", "condition", SlimefunAst.expr(t.getCondition()),
                "then", statements(t.getThenStatement()), "otherwise", statements(t.getElseStatement()), "line", line(t)));
        } else {
            result.add(SlimefunAst.obj("kind", "other", "syntax", tree.getKind().name(), "line", line(tree),
                "registrations", registrations(tree), "assigned", assigned(tree)));
        }
        return result;
    }

    static List<Object> registrations(Tree tree) {
        List<Object> lines = new ArrayList<>();
        new TreeScanner<Void, Void>() {
            @Override public Void visitMethodInvocation(MethodInvocationTree node, Void ignored) {
                ExpressionTree select = node.getMethodSelect();
                if (select instanceof MemberSelectTree member && member.getIdentifier().contentEquals("register")) lines.add(line(node));
                return super.visitMethodInvocation(node, ignored);
            }
        }.scan(tree, null);
        return lines;
    }

    static List<Object> assigned(Tree tree) {
        Set<Object> names = new LinkedHashSet<>();
        new TreeScanner<Void, Void>() {
            @Override public Void visitAssignment(AssignmentTree node, Void ignored) {
                names.add(node.getVariable().toString());
                return super.visitAssignment(node, ignored);
            }
            @Override public Void visitCompoundAssignment(CompoundAssignmentTree node, Void ignored) {
                names.add(node.getVariable().toString());
                return super.visitCompoundAssignment(node, ignored);
            }
        }.scan(tree, null);
        return new ArrayList<>(names);
    }

    static List<Object> processing(Tree tree) {
        List<Object> lines = new ArrayList<>();
        new TreeScanner<Void, Void>() {
            @Override public Void visitNewClass(NewClassTree node, Void ignored) {
                if (node.getIdentifier().toString().endsWith("MachineRecipe")) lines.add(line(node));
                return super.visitNewClass(node, ignored);
            }
            @Override public Void visitMethodInvocation(MethodInvocationTree node, Void ignored) {
                String select = node.getMethodSelect().toString();
                if (select.equals("registerRecipe") || select.endsWith(".registerRecipe")) lines.add(line(node));
                return super.visitMethodInvocation(node, ignored);
            }
        }.scan(tree, null);
        return lines;
    }

    static Map<String, Object> method(MethodTree method) {
        return SlimefunAst.obj("name", method.getName().toString(),
            "params", method.getParameters().stream().map(p -> SlimefunAst.obj("name", p.getName().toString(), "type", p.getType().toString(), "varargs", p.toString().contains("..."))).toList(),
            "body", statements(method.getBody()), "line", line(method));
    }

    static void collect(ClassTree tree, String packageName, String file, List<Object> imports, List<Object> classes) {
        List<Object> fields = new ArrayList<>(), methods = new ArrayList<>(), constructors = new ArrayList<>(), registrations = new ArrayList<>(), recipes = new ArrayList<>();
        for (Tree member : tree.getMembers()) {
            if (member instanceof ClassTree nested) { collect(nested, packageName, file, imports, classes); continue; }
            registrations.addAll(registrations(member));
            recipes.addAll(processing(member));
            if (member instanceof VariableTree field) {
                fields.add(SlimefunAst.obj("name", field.getName().toString(), "type", field.getType().toString(),
                    "value", SlimefunAst.expr(field.getInitializer()), "line", line(field)));
            } else if (member instanceof MethodTree method && method.getBody() != null) {
                (method.getName().contentEquals("<init>") ? constructors : methods).add(method(method));
            }
        }
        classes.add(SlimefunAst.obj("name", tree.getSimpleName().toString(), "package", packageName, "file", file,
            "extends", tree.getExtendsClause() == null ? null : tree.getExtendsClause().toString(),
            "fields", fields, "methods", methods, "constructors", constructors, "registrationLines", registrations,
            "staticImports", imports, "processingLines", recipes));
    }

    public static void main(String[] args) throws Exception {
        Path root = Path.of(args[0]).toRealPath(), output = Path.of(args[1]);
        List<Path> files;
        try (var walk = Files.walk(root)) {
            files = walk.filter(p -> p.toString().endsWith(".java")).sorted().toList();
        }
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        DiagnosticCollector<JavaFileObject> diagnostics = new DiagnosticCollector<>();
        List<Object> classes = new ArrayList<>(), errors = new ArrayList<>();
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
                for (Tree type : parsed.getTypeDecls())
                    if (type instanceof ClassTree tree) collect(tree, packageName, file, imports, classes);
            }
        }
        for (var diagnostic : diagnostics.getDiagnostics())
            if (diagnostic.getKind() == Diagnostic.Kind.ERROR) errors.add(diagnostic.getMessage(null));
        Files.writeString(output, SlimefunAst.json(SlimefunAst.obj("schema", "OB-SF Addon AST V1", "files", files.size(),
            "classes", classes, "errors", errors)), StandardCharsets.UTF_8);
    }
}
