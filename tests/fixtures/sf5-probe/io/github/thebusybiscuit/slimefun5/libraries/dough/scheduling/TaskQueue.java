package io.github.thebusybiscuit.slimefun5.libraries.dough.scheduling;
public class TaskQueue {
    public static final java.util.List<Runnable> pending=new java.util.ArrayList<>();
    public TaskQueue thenRun(int delay,Runnable task) { pending.add(task); return this; }
    public void execute() {}
}
