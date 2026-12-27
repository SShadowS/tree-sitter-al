// expect: * accept
// source: issue #46: a parent-list #if group inside a header arm
interface IBaseA
{
    procedure A(): Integer;
}

interface IBaseB
{
    procedure B(): Integer;
}

#if X
interface ISplit extends IBaseA
#if Y
, IBaseB
#endif
#else
interface ISplit extends IBaseB
#endif
{
    procedure S(): Integer;
}
