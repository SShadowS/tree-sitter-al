// expect: * accept
// source: issue #46: only one arm carries extends
interface IBaseA
{
    procedure A(): Integer;
}

interface IBaseB
{
    procedure B(): Integer;
}

#if X
interface ISplit
#else
interface ISplit extends IBaseA, IBaseB
#endif
{
    procedure S(): Integer;
}
