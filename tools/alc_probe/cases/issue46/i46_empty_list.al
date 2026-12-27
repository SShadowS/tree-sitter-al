// expect: * accept
// source: issue #46: an empty extends list in one arm
interface IBaseA
{
    procedure A(): Integer;
}

interface IBaseB
{
    procedure B(): Integer;
}

#if X
interface ISplit extends
#else
interface ISplit extends IBaseA
#endif
{
    procedure S(): Integer;
}
