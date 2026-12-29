public final class Toy {
    public int charge=20, input=2, output=0, machineTick=0, mcTick=10, elapsed=0, phase=0;
    public int before, requested, inflow;
    public boolean debit(int amount){
        before=charge;
        requested=amount;
        if(charge<amount)return false;
        charge-=amount;
        return true;
    }
    public void step(int action) {
        mcTick+=2;
        elapsed+=103;
        machineTick++;
        switch(action) {
            case 0 -> phase=1;
            case 1 -> {
                if(input==0) phase=6;
                else if(charge<7){debit(7);phase=7;}
                else {
                    debit(3);
                    debit(4);
                    input--;
                    phase=2;
                }
            }
            case 2 -> phase=3;
            case 3 -> phase=4;
            case 4 -> {
                if(output>=2) phase=8;
                else {
                    output+=2;
                    phase=5;
                }
            }
            case 5 -> phase=9;
            default -> throw new IllegalArgumentException();
        }
    }
}

