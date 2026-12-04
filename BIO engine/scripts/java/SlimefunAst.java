import com.sun.source.tree.*;
import com.sun.source.util.*;
import javax.tools.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.io.*;

// Syntax only: never loads or executes Slimefun/Bukkit classes or processors.
// Java source-file mode requires a JDK (17+). All outputs use CREATE_NEW.
public class SlimefunAst {
    static Map<String,Object> obj(Object... values) {
        Map<String,Object> result = new LinkedHashMap<>();
        for (int i=0;i<values.length;i+=2) result.put((String)values[i], values[i+1]);
        return result;
    }
    static Object expr(Tree tree) {
        if (tree == null) return null;
        if (tree instanceof LiteralTree t) return obj("kind","literal","value",t.getValue(),"literalType",t.getKind().name());
        if (tree instanceof IdentifierTree || tree instanceof MemberSelectTree)
            return obj("kind","ref","name",tree.toString());
        if (tree instanceof ParenthesizedTree t) return expr(t.getExpression());
        if (tree instanceof ConditionalExpressionTree t)
            return obj("kind","conditional","condition",expr(t.getCondition()),
                "whenTrue",expr(t.getTrueExpression()),"whenFalse",expr(t.getFalseExpression()),"raw",t.toString());
        if (tree instanceof TypeCastTree t) return obj("kind","cast","type",t.getType().toString(),"value",expr(t.getExpression()));
        if (tree instanceof NewClassTree t) return obj("kind","new","type",t.getIdentifier().toString(),
            "args",t.getArguments().stream().map(SlimefunAst::expr).toList(),"anonymous",t.getClassBody()!=null);
        if (tree instanceof NewArrayTree t) return obj("kind","array","type",String.valueOf(t.getType()),
            "values",t.getInitializers()==null?null:t.getInitializers().stream().map(SlimefunAst::expr).toList(),
            "dimensions",t.getDimensions().stream().map(SlimefunAst::expr).toList());
        if (tree instanceof MethodInvocationTree t) {
            Tree select=t.getMethodSelect();
            Object receiver=null;
            String name=select.toString();
            if (select instanceof MemberSelectTree s) { receiver=expr(s.getExpression()); name=s.getIdentifier().toString(); }
            return obj("kind","call","name",name,"receiver",receiver,
                "args",t.getArguments().stream().map(SlimefunAst::expr).toList());
        }
        if (tree instanceof BinaryTree t) return obj("kind","binary","operator",t.getKind().name(),"left",expr(t.getLeftOperand()),"right",expr(t.getRightOperand()));
        if (tree instanceof AssignmentTree t) return obj("kind","assignment","target",t.getVariable().toString(),"value",expr(t.getExpression()));
        return obj("kind","unsupported","syntax",tree.getKind().name(),"raw",tree.toString());
    }
    static List<Object> preRegisterBody(MethodTree method) {
        List<Object> body=new ArrayList<>();
        for (StatementTree stmt:method.getBody().getStatements()) {
            body.add(stmt instanceof ExpressionStatementTree e ? expr(e.getExpression()) : obj("kind","unsupported"));
        }
        return body;
    }
    static boolean deferredHandler(MethodTree method) {
        if (method.getBody().getStatements().size()!=1 ||
            !(method.getBody().getStatements().get(0) instanceof ReturnTree result)) return false;
        Tree value=result.getExpression();
        if (value instanceof LambdaExpressionTree) return true;
        if (value instanceof MemberReferenceTree) return value.toString().equals("PlayerRightClickEvent::cancel");
        if (!(value instanceof NewClassTree n) || n.getEnclosingExpression()!=null ||
            !n.getIdentifier().toString().equals("BlockPlaceHandler") || n.getClassBody()==null ||
            n.getArguments().size()!=1 || !(n.getArguments().get(0) instanceof LiteralTree flag) ||
            !Boolean.FALSE.equals(flag.getValue())) return false;
        var members=n.getClassBody().getMembers();
        return members.size()==1 && members.get(0) instanceof MethodTree m &&
            m.getName().contentEquals("onPlayerPlace") && m.getParameters().size()==1 &&
            m.getParameters().get(0).getType().toString().equals("BlockPlaceEvent");
    }
    static String json(Object value) {
        if(value==null) return "null";
        if(value instanceof Number || value instanceof Boolean) return value.toString();
        if(value instanceof Map<?,?> map) {
            List<String> parts=new ArrayList<>();
            map.forEach((k,v)->parts.add(json(k.toString())+":"+json(v)));
            return "{"+String.join(",",parts)+"}";
        }
        if(value instanceof Iterable<?> list) {
            List<String> parts=new ArrayList<>(); for(Object v:list) parts.add(json(v));
            return "["+String.join(",",parts)+"]";
        }
        StringBuilder result=new StringBuilder("\"");
        for(char c:value.toString().toCharArray()) {
            switch(c) {
                case '"' -> result.append("\\\""); case '\\' -> result.append("\\\\");
                case '\n' -> result.append("\\n"); case '\r' -> result.append("\\r"); case '\t' -> result.append("\\t");
                default -> { if(c<32) result.append(String.format("\\u%04x",(int)c)); else result.append(c); }
            }
        }
        return result.append('"').toString();
    }
    public static void main(String[] args) throws Exception {
        if(args.length!=2) throw new IllegalArgumentException("Usage: java SlimefunAst.java <source-root> <fresh-output.json>");
        Path root=Path.of(args[0]).toRealPath(), output=Path.of(args[1]).toAbsolutePath();
        if(Files.exists(output)) throw new IOException("Output already exists: "+output);
        JavaCompiler compiler=ToolProvider.getSystemJavaCompiler();
        if(compiler==null) throw new IllegalStateException("A JDK is required, not a JRE");
        List<Path> paths;
        try(var walk=Files.walk(root)) {
            paths=walk.filter(p->p.toString().endsWith(".java") && Files.isRegularFile(p) && !Files.isSymbolicLink(p)).sorted().toList();
        }
        if(paths.isEmpty()) throw new IOException("No Java sources found");
        var diagnostics=new DiagnosticCollector<JavaFileObject>();
        List<Object> classes=new ArrayList<>(), registrations=new ArrayList<>(), errors=new ArrayList<>(),
            machineRecipeCalls=new ArrayList<>();
        List<Object> machinePrograms=new ArrayList<>();
        try(StandardJavaFileManager manager=compiler.getStandardFileManager(diagnostics,Locale.ROOT,StandardCharsets.UTF_8)) {
            JavacTask task=(JavacTask)compiler.getTask(null,manager,diagnostics,List.of("-proc:none"),null,
                manager.getJavaFileObjectsFromPaths(paths));
            var units=task.parse();
            var positions=Trees.instance(task).getSourcePositions();
            for(CompilationUnitTree unit:units) {
                String file=root.relativize(Path.of(unit.getSourceFile().toUri())).toString().replace('\\','/');
                new TreePathScanner<Void,Void>() {
                    Map<String,Object> location(Tree tree) {
                        long pos=positions.getStartPosition(unit,tree);
                        return obj("file",file,"line",pos<0?null:unit.getLineMap().getLineNumber(pos));
                    }
                    Long lineOf(Tree tree) {
                        long pos=positions.getStartPosition(unit,tree);
                        return pos<0?null:unit.getLineMap().getLineNumber(pos);
                    }
                    // Flat, total survey of everything a member can execute: calls, object
                    // creations, writes, method references and local declarations. Lambda and
                    // class bodies are marked deferred, branches/loops mark the effect
                    // conditional, so a reader can tell "runs now, unconditionally" from the rest.
                    List<Object> effects(Tree body) {
                        if(body==null) return List.of();
                        List<Object> out=new ArrayList<>();
                        int[] depth=new int[2];
                        Set<Tree> presetCallbacks=Collections.newSetFromMap(new IdentityHashMap<>());
                        new TreeScanner<Void,Void>() {
                            void record(Tree tree, Object... values) {
                                Map<String,Object> effect=obj(values);
                                effect.put("conditional",depth[0]>0);
                                effect.put("deferred",depth[1]>0);
                                effect.put("line",lineOf(tree));
                                out.add(effect);
                            }
                            Void branch(Tree condition, List<? extends Tree> branches) {
                                scan(condition,null);
                                depth[0]++;
                                for(Tree branch:branches) scan(branch,null);
                                depth[0]--;
                                return null;
                            }
                            public Void visitMethodInvocation(MethodInvocationTree t,Void p) {
                                Tree select=t.getMethodSelect();
                                Object receiver=null;
                                String name=select.toString();
                                if(select instanceof MemberSelectTree s) { receiver=expr(s.getExpression()); name=s.getIdentifier().toString(); }
                                var args=t.getArguments();
                                if(((name.equals("createHeaderlessPreset") && args.size()==3) ||
                                    (name.equals("createPreset") && args.size()==4)) &&
                                    args.get(0) instanceof IdentifierTree item && item.getName().contentEquals("this"))
                                    presetCallbacks.add(args.get(args.size()-1));
                                record(t,"kind","call","name",name,"argc",t.getArguments().size(),"receiver",receiver);
                                return super.visitMethodInvocation(t,p);
                            }
                            public Void visitNewClass(NewClassTree t,Void p) {
                                record(t,"kind","new","type",t.getIdentifier().toString(),"argc",t.getArguments().size(),
                                    "anonymous",t.getClassBody()!=null);
                                scan(t.getEnclosingExpression(),p);
                                scan(t.getIdentifier(),p);
                                scan(t.getArguments(),p);
                                if(t.getClassBody()!=null) { depth[1]++; scan(t.getClassBody(),p); depth[1]--; }
                                return null;
                            }
                            public Void visitAssignment(AssignmentTree t,Void p) {
                                record(t,"kind","assignment","target",t.getVariable().toString());
                                return super.visitAssignment(t,p);
                            }
                            public Void visitCompoundAssignment(CompoundAssignmentTree t,Void p) {
                                record(t,"kind","assignment","target",t.getVariable().toString());
                                return super.visitCompoundAssignment(t,p);
                            }
                            public Void visitUnary(UnaryTree t,Void p) {
                                switch(t.getKind()) {
                                    case PREFIX_INCREMENT, PREFIX_DECREMENT, POSTFIX_INCREMENT, POSTFIX_DECREMENT ->
                                        record(t,"kind","assignment","target",t.getExpression().toString());
                                    default -> {}
                                }
                                return super.visitUnary(t,p);
                            }
                            public Void visitVariable(VariableTree t,Void p) {
                                record(t,"kind","variable","name",t.getName().toString(),"type",String.valueOf(t.getType()),
                                    "value",expr(t.getInitializer()));
                                return super.visitVariable(t,p);
                            }
                            public Void visitMemberReference(MemberReferenceTree t,Void p) {
                                record(t,"kind","reference","raw",t.toString(),"name",t.getName().toString(),
                                    "presetCallback",presetCallbacks.contains(t));
                                return super.visitMemberReference(t,p);
                            }
                            public Void visitLambdaExpression(LambdaExpressionTree t,Void p) {
                                depth[1]++;
                                Void result=super.visitLambdaExpression(t,p);
                                depth[1]--;
                                return result;
                            }
                            public Void visitClass(ClassTree t,Void p) {
                                depth[1]++;
                                Void result=super.visitClass(t,p);
                                depth[1]--;
                                return result;
                            }
                            public Void visitIf(IfTree t,Void p) {
                                return branch(t.getCondition(),Arrays.asList(t.getThenStatement(),t.getElseStatement()));
                            }
                            public Void visitConditionalExpression(ConditionalExpressionTree t,Void p) {
                                return branch(t.getCondition(),List.of(t.getTrueExpression(),t.getFalseExpression()));
                            }
                            public Void visitBinary(BinaryTree t,Void p) {
                                return switch(t.getKind()) {
                                    case CONDITIONAL_AND, CONDITIONAL_OR -> branch(t.getLeftOperand(),List.of(t.getRightOperand()));
                                    default -> super.visitBinary(t,p);
                                };
                            }
                            public Void visitWhileLoop(WhileLoopTree t,Void p) { return branch(t.getCondition(),List.of(t.getStatement())); }
                            public Void visitDoWhileLoop(DoWhileLoopTree t,Void p) { return branch(t.getCondition(),List.of(t.getStatement())); }
                            public Void visitForLoop(ForLoopTree t,Void p) {
                                scan(t.getInitializer(),p);
                                depth[0]++;
                                scan(t.getCondition(),p); scan(t.getUpdate(),p); scan(t.getStatement(),p);
                                depth[0]--;
                                return null;
                            }
                            public Void visitEnhancedForLoop(EnhancedForLoopTree t,Void p) {
                                scan(t.getExpression(),p);
                                depth[0]++;
                                scan(t.getVariable(),p); scan(t.getStatement(),p);
                                depth[0]--;
                                return null;
                            }
                            public Void visitSwitch(SwitchTree t,Void p) { return branch(t.getExpression(),t.getCases()); }
                            public Void visitSwitchExpression(SwitchExpressionTree t,Void p) { return branch(t.getExpression(),t.getCases()); }
                            public Void visitTry(TryTree t,Void p) {
                                depth[0]++;
                                Void result=super.visitTry(t,p);
                                depth[0]--;
                                return result;
                            }
                        }.scan(body,null);
                        return out;
                    }
                    Object controlFlow(StatementTree statement) {
                        if(statement instanceof BlockTree block) return obj("kind","block","statements",
                            block.getStatements().stream().map(this::controlFlow).toList());
                        if(statement instanceof IfTree branch) return obj("kind","if","condition",expr(branch.getCondition()),
                            "then",controlFlow(branch.getThenStatement()),"else",
                            branch.getElseStatement()==null?null:controlFlow(branch.getElseStatement()),"source",location(statement));
                        if(statement instanceof ReturnTree exit) return obj("kind","return","value",expr(exit.getExpression()),"source",location(statement));
                        if(statement instanceof ThrowTree exit) return obj("kind","throw","value",expr(exit.getExpression()),"source",location(statement));
                        if(statement instanceof ExpressionStatementTree expression) return obj("kind","expression",
                            "expression",expr(expression.getExpression()),"source",location(statement));
                        if(statement instanceof EmptyStatementTree) return obj("kind","empty");
                        return obj("kind","unsupported-control-flow","syntax",statement.getKind().name(),"source",location(statement));
                    }
                    boolean delegatesToSuper(MethodTree method) {
                        if(method.getBody()==null) return false;
                        for(StatementTree statement:method.getBody().getStatements()) {
                            if(statement instanceof ExpressionStatementTree e &&
                                e.getExpression() instanceof MethodInvocationTree call &&
                                call.getMethodSelect() instanceof MemberSelectTree select &&
                                select.getExpression() instanceof IdentifierTree receiver &&
                                receiver.getName().contentEquals("super") &&
                                select.getIdentifier().contentEquals(method.getName()) &&
                                call.getArguments().size()==method.getParameters().size()) return true;
                            if(!(statement instanceof ExpressionStatementTree || statement instanceof VariableTree ||
                                statement instanceof EmptyStatementTree)) return false;
                        }
                        return false;
                    }
                    Map<String,Object> span(Tree tree) {
                        var result=location(tree);
                        long start=positions.getStartPosition(unit,tree), end=positions.getEndPosition(unit,tree);
                        if(start>=0 && end>start) {
                            result.put("column",unit.getLineMap().getColumnNumber(start));
                            result.put("endLine",unit.getLineMap().getLineNumber(end-1));
                            result.put("endColumn",unit.getLineMap().getColumnNumber(end-1));
                        }
                        return result;
                    }
                    List<Object> recipeBlock(StatementTree tree) {
                        if(tree==null) return List.of();
                        if(tree instanceof BlockTree block) return block.getStatements().stream().map(this::recipeStatement).toList();
                        return List.of(recipeStatement(tree));
                    }
                    Object recipeStatement(StatementTree tree) {
                        if(tree instanceof IfTree t) return obj("kind","if","condition",expr(t.getCondition()),
                            "whenTrue",recipeBlock(t.getThenStatement()),"whenFalse",recipeBlock(t.getElseStatement()),"source",span(t));
                        if(tree instanceof VariableTree t) return obj("kind","variable","name",t.getName().toString(),
                            "type",t.getType().toString(),"value",expr(t.getInitializer()),"source",span(t));
                        if(tree instanceof EnhancedForLoopTree t) return obj("kind","foreach","variable",recipeStatement(t.getVariable()),
                            "iterable",expr(t.getExpression()),"body",recipeBlock(t.getStatement()),"source",span(t));
                        if(tree instanceof ForLoopTree t) return obj("kind","for","initializers",t.getInitializer().stream().map(this::recipeStatement).toList(),
                            "condition",expr(t.getCondition()),"updates",t.getUpdate().stream().map(update ->
                                update.getExpression() instanceof CompoundAssignmentTree change
                                    ? obj("kind","compound","operator",change.getKind().name(),"target",expr(change.getVariable()),
                                        "value",expr(change.getExpression()))
                                    : expr(update.getExpression())).toList(),
                            "body",recipeBlock(t.getStatement()),"source",span(t));
                        if(tree instanceof ExpressionStatementTree t)
                            return obj("kind","expression","expression",expr(t.getExpression()),"source",span(t.getExpression()));
                        if(tree instanceof ReturnTree t) return obj("kind","return","value",expr(t.getExpression()),"source",span(t));
                        return obj("kind","unsupported","syntax",tree.getKind().name(),"source",span(tree));
                    }
                    Object localReceiverOrigin(MemberSelectTree select, MethodInvocationTree invocation) {
                        if (!(select.getExpression() instanceof IdentifierTree id)) return null;
                        TreePath statementPath=getCurrentPath().getParentPath();
                        if (statementPath==null || !(statementPath.getLeaf() instanceof ExpressionStatementTree stmt) ||
                            stmt.getExpression()!=invocation || statementPath.getParentPath()==null ||
                            !(statementPath.getParentPath().getLeaf() instanceof BlockTree block)) return null;
                        var statements=block.getStatements();
                        int index=statements.indexOf(stmt);
                        // An adjacent declaration in the same block provides the
                        // initializer without crossing reassignments or escapes.
                        if (index<1 || !(statements.get(index-1) instanceof VariableTree declaration) ||
                            !declaration.getName().contentEquals(id.getName()) || declaration.getInitializer()==null) return null;
                        return obj("name",id.getName().toString(),"type",declaration.getType().toString(),
                            "initializer",expr(declaration.getInitializer()),"source",location(declaration));
                    }
                    public Void visitClass(ClassTree tree,Void unused) {
                        if(tree.getSimpleName().length()==0) return super.visitClass(tree,unused);
                        List<Object> fields=new ArrayList<>(), constructors=new ArrayList<>(), recipeOverrides=new ArrayList<>();
                        List<Object> methods=new ArrayList<>(), initializerEffects=new ArrayList<>();
                        Map<String,Object> handlerMethods=new LinkedHashMap<>();
                        List<Object> recipeMethods=new ArrayList<>();
                        boolean recipeClass=tree.getMembers().stream().anyMatch(member ->
                            member instanceof MethodTree method && (method.getName().contentEquals("registerDefaultRecipes") ||
                                method.getName().contentEquals("getMachineIdentifier")));
                        for(Tree member:tree.getMembers()) {
                            if(recipeClass && member instanceof MethodTree m && m.getReturnType()!=null) {
                                String methodName=m.getName().toString();
                                boolean privateMethod=m.getModifiers().getFlags().contains(javax.lang.model.element.Modifier.PRIVATE);
                                if(m.getBody()!=null && (privateMethod || methodName.equals("registerDefaultRecipes") ||
                                    methodName.equals("getMachineIdentifier") || methodName.equals("load"))) {
                                    recipeMethods.add(obj("name",methodName,"private",privateMethod,"returnType",m.getReturnType().toString(),
                                        "static",m.getModifiers().getFlags().contains(javax.lang.model.element.Modifier.STATIC),
                                        "parameters",m.getParameters().stream().map(p->obj("name",p.getName().toString(),
                                            "type",p.getType().toString(),"varargs",p.toString().contains("..."))).toList(),
                                        "body",recipeBlock(m.getBody()),"source",span(m)));
                                }
                            }
                            if(member instanceof VariableTree v) {
                                fields.add(obj("name",v.getName().toString(),"type",String.valueOf(v.getType()),
                                    "modifiers",v.getModifiers().getFlags().toString(),"value",expr(v.getInitializer()),"source",location(v)));
                                initializerEffects.addAll(effects(v.getInitializer()));
                            }
                            if(member instanceof BlockTree b) initializerEffects.addAll(effects(b));
                            if(member instanceof MethodTree m && m.getReturnType()!=null) {
                                methods.add(obj("name",m.getName().toString(),"returnType",m.getReturnType().toString(),
                                    "modifiers",m.getModifiers().getFlags().toString(),
                                    "params",m.getParameters().stream().map(v->obj("name",v.getName().toString(),
                                        "type",v.getType().toString(),"varargs",v.toString().contains("..."))).toList(),
                                    "statements",m.getBody()==null?null:m.getBody().getStatements().size(),
                                    "effects",effects(m.getBody()),"delegatesToSuper",delegatesToSuper(m),
                                    "controlFlow",m.getBody()==null?null:controlFlow(m.getBody()),"source",location(m)));
                            }
                            if(member instanceof MethodTree m && m.getReturnType()==null) {
                                List<Object> body=new ArrayList<>();
                                if(m.getBody()!=null) for(StatementTree statement:m.getBody().getStatements()) {
                                    body.add(statement instanceof ExpressionStatementTree e ? expr(e.getExpression()) :
                                        obj("kind","unsupported","syntax",statement.getKind().name(),"raw",statement.toString()));
                                }
                                constructors.add(obj("params",m.getParameters().stream().map(v->obj("name",v.getName().toString(),"type",v.getType().toString(),
                                        "varargs",v.toString().contains("..."))).toList(),
                                    "body",body,"effects",effects(m.getBody()),"source",location(m)));
                            }
                            if(member instanceof MethodTree m && m.getReturnType()!=null &&
                                List.of("getRecipeOutput","getRecipeType","getRecipe","getId","register","registerRecipe","load",
                                    "preRegister","postRegister").contains(m.getName().toString())) recipeOverrides.add(m.getName().toString());
                            if(member instanceof MethodTree m && m.getBody()!=null && m.getParameters().isEmpty()) {
                                String name=m.getName().toString();
                                if(name.equals("preRegister")) handlerMethods.put(name,obj("body",preRegisterBody(m),"source",location(m)));
                                if(name.equals("getItemHandler") || name.equals("onShoot"))
                                    handlerMethods.put(name,obj("type",m.getReturnType().toString(),"deferred",deferredHandler(m),"source",location(m)));
                            }
                        }
                        classes.add(obj("name",tree.getSimpleName().toString(),"package",String.valueOf(unit.getPackageName()),
                            "extends",String.valueOf(tree.getExtendsClause()),"fields",fields,"constructors",constructors,
                            "recipeOverrides",recipeOverrides,"handlerMethods",handlerMethods,
                            "implements",tree.getImplementsClause().stream().map(Object::toString).toList(),
                            "methods",methods,"initializerEffects",initializerEffects,
                            "staticImports",unit.getImports().stream().filter(ImportTree::isStatic)
                                .map(value->value.getQualifiedIdentifier().toString()).toList(),
                            "source",location(tree)));
                        if(recipeClass) machinePrograms.add(obj("owner",tree.getSimpleName().toString(),"source",span(tree),
                            "imports",unit.getImports().stream().map(value->value.getQualifiedIdentifier().toString()).toList(),
                            "methods",recipeMethods));
                        return super.visitClass(tree,unused);
                    }
                    public Void visitMethodInvocation(MethodInvocationTree tree,Void unused) {
                        Tree select=tree.getMethodSelect();
                        String called=select instanceof MemberSelectTree access ? access.getIdentifier().toString() : select.toString();
                        if (List.of("registerRecipe", "registerMachineRecipe", "add").contains(called)) {
                            String owner=null, method=null;
                            for(TreePath p=getCurrentPath().getParentPath();p!=null;p=p.getParentPath()) {
                                if(owner==null && p.getLeaf() instanceof ClassTree c) owner=c.getSimpleName().toString();
                                if(method==null && p.getLeaf() instanceof MethodTree m) method=m.getName().toString();
                                if(owner!=null && method!=null) break;
                            }
                            boolean listEntry = "registerDefaultRecipes".equals(method) && select.toString().equals("recipes.add");
                            boolean registration = called.equals("registerMachineRecipe") ||
                                (called.equals("registerRecipe") && !called.equals(method));
                            if (owner!=null && method!=null && (listEntry || registration)) {
                                machineRecipeCalls.add(obj("owner",owner,"method",method,"expression",expr(tree),"source",location(tree)));
                            }
                        }
                        if(tree.getMethodSelect() instanceof MemberSelectTree s && s.getIdentifier().contentEquals("register")) {
                            List<String> contexts=new ArrayList<>();
                            String owner=null, method=null;
                            for(TreePath p=getCurrentPath().getParentPath();p!=null;p=p.getParentPath()) {
                                switch(p.getLeaf().getKind()) {
                                    case IF, FOR_LOOP, ENHANCED_FOR_LOOP, WHILE_LOOP, DO_WHILE_LOOP, SWITCH, SWITCH_EXPRESSION, LAMBDA_EXPRESSION -> contexts.add(p.getLeaf().getKind().name());
                                    default -> {}
                                }
                                if(owner==null && p.getLeaf() instanceof ClassTree c) owner=c.getSimpleName().toString();
                                if(method==null && p.getLeaf() instanceof MethodTree m) method=m.getName().toString();
                            }
                            var registration=obj("expression",expr(s.getExpression()),"source",location(tree),"contexts",contexts,
                                "owner",owner,"method",method,"arguments",tree.getArguments().stream().map(SlimefunAst::expr).toList());
                            Object origin=localReceiverOrigin(s,tree);
                            if(origin!=null) registration.put("receiverOrigin",origin);
                            registrations.add(registration);
                        }
                        return super.visitMethodInvocation(tree,unused);
                    }
                }.scan(unit,null);
            }
        }
        for(var d:diagnostics.getDiagnostics()) if(d.getKind()==Diagnostic.Kind.ERROR)
            errors.add(obj("status","ERROR","file",d.getSource()==null?null:root.relativize(Path.of(d.getSource().toUri())).toString().replace('\\','/'),
                "line",d.getLineNumber(),"message",d.getMessage(Locale.ROOT)));
        var result=obj("schema","OB-SF Java AST V1","subclassEffectsVersion",1,"controlFlowVersion",1,"files",paths.size(),"classes",classes,"registrations",registrations,
            "machineRecipeCalls",machineRecipeCalls,"machinePrograms",machinePrograms,"diagnostics",errors);
        Files.createDirectories(output.getParent());
        try(var writer=Files.newBufferedWriter(output,StandardCharsets.UTF_8,StandardOpenOption.CREATE_NEW)) { writer.write(json(result)); }
        System.out.println("Java AST: files="+paths.size()+", registrations="+registrations.size()+", syntaxErrors="+errors.size()+", output="+output);
        if(!errors.isEmpty()) System.exit(2);
    }
}
