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
            List<Object> catches = new ArrayList<>();
            for (CatchTree handler : attempt.getCatches()) catches.add(statements(handler.getBlock()));
            if (!attempt.getResources().isEmpty()) result.add(effects(attempt, "TRY_RESOURCES"));
            result.add(SlimefunAst.obj("kind", "try", "block", statements(attempt.getBlock()), "catches", catches,
                "finalizer", statements(attempt.getFinallyBlock()), "line", line(attempt)));
        } else if (tree instanceof ThrowTree) {
            result.add(SlimefunAst.obj("kind", "throw", "line", line(tree)));
        } else if (tree instanceof BlockTree block) {
            for (StatementTree statement : block.getStatements()) result.addAll(statements(statement));
        } else if (tree instanceof ExpressionStatementTree t) {
            if (t.getExpression() instanceof AssignmentTree change && change.getVariable() instanceof ArrayAccessTree access) {
                result.add(SlimefunAst.obj("kind", "arrayset", "array", SlimefunAst.expr(access.getExpression()),
                    "index", SlimefunAst.expr(access.getIndex()), "value", SlimefunAst.expr(change.getExpression()),
                    "line", line(t), "refs", refs(t)));
            } else {
                result.add(SlimefunAst.obj("kind", "expr", "expr", SlimefunAst.expr(t.getExpression()), "line", line(t),
                    "assigned", assigned(t), "refs", refs(t)));
            }
            lambdas(t, result);
        } else if (tree instanceof VariableTree t) {
            result.add(SlimefunAst.obj("kind", "var", "name", t.getName().toString(),
                "type", t.getType() == null ? null : t.getType().toString(),
                "value", SlimefunAst.expr(t.getInitializer()), "line", line(t), "refs", refs(t)));
            lambdas(t, result);
        } else if (tree instanceof ReturnTree t) {
            result.add(SlimefunAst.obj("kind", "return", "value", SlimefunAst.expr(t.getExpression()), "line", line(t)));
        } else if (tree instanceof IfTree t) {
            result.add(SlimefunAst.obj("kind", "if", "condition", SlimefunAst.expr(t.getCondition()),
                "then", statements(t.getThenStatement()), "otherwise", statements(t.getElseStatement()), "line", line(t)));
        } else {
            result.add(effects(tree, tree.getKind().name()));
        }
        return result;
    }

    static Map<String, Object> effects(Tree tree, String syntax) {
        return SlimefunAst.obj("kind", "other", "syntax", syntax, "line", line(tree),
            "registrations", registrations(tree), "assigned", assigned(tree), "refs", refs(tree),
            "calls", calls(tree), "returns", escapes(tree, ReturnTree.class), "throws", escapes(tree, ThrowTree.class));
    }

    static void lambdas(Tree tree, List<Object> result) {
        new TreeScanner<Void, Void>() {
            @Override public Void visitLambdaExpression(LambdaExpressionTree node, Void ignored) {
                result.add(effects(node, "LAMBDA"));
                return null;
            }
        }.scan(tree, null);
    }

    static final java.util.regex.Pattern MUTATOR =
        java.util.regex.Pattern.compile("^(set|add|remove|fill|replace|put|clear|sort|swap|reverse|shuffle|copy).*");

    static String place(Tree tree) {
        if (tree instanceof ArrayAccessTree access) return place(access.getExpression());
        if (tree instanceof ParenthesizedTree inner) return place(inner.getExpression());
        return tree instanceof IdentifierTree || tree instanceof MemberSelectTree ? tree.toString() : null;
    }

    static List<Object> refs(Tree tree) {
        Set<Object> names = new LinkedHashSet<>();
        new TreeScanner<Void, Void>() {
            void note(Tree value) {
                String name = value == null ? null : place(value);
                if (name != null) names.add(name);
            }
            @Override public Void visitMethodInvocation(MethodInvocationTree node, Void ignored) {
                if (node.getMethodSelect() instanceof MemberSelectTree member) {
                    String name = member.getIdentifier().toString();
                    if (MUTATOR.matcher(name).matches()) note(member.getExpression());
                    if (!name.equals("register")) node.getArguments().forEach(this::note);
                } else node.getArguments().forEach(this::note);
                return super.visitMethodInvocation(node, ignored);
            }
            @Override public Void visitVariable(VariableTree node, Void ignored) {
                note(node.getInitializer());
                return super.visitVariable(node, ignored);
            }
            @Override public Void visitEnhancedForLoop(EnhancedForLoopTree node, Void ignored) {
                if (refs(node.getStatement()).contains(node.getVariable().getName().toString())) note(node.getExpression());
                return super.visitEnhancedForLoop(node, ignored);
            }
        }.scan(tree, null);
        return new ArrayList<>(names);
    }

    static List<Object> calls(Tree tree) {
        Set<Object> names = new LinkedHashSet<>();
        new TreeScanner<Void, Void>() {
            @Override public Void visitMethodInvocation(MethodInvocationTree node, Void ignored) {
                names.add(node.getMethodSelect().toString());
                return super.visitMethodInvocation(node, ignored);
            }
        }.scan(tree, null);
        return new ArrayList<>(names);
    }

    static boolean escapes(Tree tree, Class<? extends Tree> exit) {
        boolean[] found = {false};
        new TreeScanner<Void, Void>() {
            @Override public Void scan(Tree node, Void ignored) {
                if (node instanceof LambdaExpressionTree || node instanceof ClassTree) return null;
                if (exit.isInstance(node)) found[0] = true;
                return super.scan(node, ignored);
            }
        }.scan(tree, null);
        return found[0];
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
            @Override public Void visitUnary(UnaryTree node, Void ignored) {
                if (node.getKind().name().endsWith("CREMENT")) names.add(node.getExpression().toString());
                return super.visitUnary(node, ignored);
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
            "returns", method.getReturnType() == null ? null : method.getReturnType().toString(),
            "isStatic", method.getModifiers().getFlags().contains(javax.lang.model.element.Modifier.STATIC),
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
                    "value", SlimefunAst.expr(field.getInitializer()), "line", line(field),
                    "isStatic", field.getModifiers().getFlags().contains(javax.lang.model.element.Modifier.STATIC)));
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
            files = walk.filter(p -> p.toString().endsWith(".java") && Files.isRegularFile(p) && !Files.isSymbolicLink(p)).sorted().toList();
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
